import fs from 'node:fs/promises'
import {createReadStream} from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import path from 'node:path'
type BackupManifestEntry = {
  path: string;
  size: number;
  sha256: string;
};

export type BackupMetadata = {
 world?:string;
  version: 1;
  name: string;
  description: string;
  createdAt: number;
  totalBytes: number;
  files: BackupManifestEntry[];
};

async function buildBackupManifest(
  root: string,
): Promise<{ files: BackupManifestEntry[]; totalBytes: number }> {
  const files: BackupManifestEntry[] = [];
  let totalBytes = 0;

  const walk = async (directory: string, relative = ''): Promise<void> => {
    const entries = await fs.readdir(directory, { withFileTypes: true });

    for (const entry of entries) {
      if (!relative&&entry.name === '.doal-backup.json') continue;

      const absolute = path.join(directory, entry.name);
      const relativePath = path.posix.join(
        relative,
        entry.name,
      );

      const stat = await fs.lstat(absolute);

      if (stat.isSymbolicLink()) {
        throw new Error(`Backup contains an unsupported symbolic link: ${relativePath}`);
      }

      if (stat.isDirectory()) {
        await walk(absolute, relativePath);
      } else if (stat.isFile()) {
        const hash=createHash('sha256');for await (const data of createReadStream(absolute))hash.update(data)
        files.push({
          path: relativePath,
          size: stat.size,
          sha256: hash.digest('hex'),
        });
        totalBytes += stat.size;
      } else {
        throw Error(`Unsupported backup entry: ${relativePath}`);
      }
    }
  };

  await walk(root);
  return { files, totalBytes };
}

export async function verifyBackupIntegrity(backupPath: string): Promise<void> {
  const metadataPath = path.join(backupPath, '.doal-backup.json');

  if(!(await fs.lstat(backupPath)).isDirectory()||!(await fs.lstat(metadataPath)).isFile())throw Error('Regular backup directory and metadata required.');
  let metadata: BackupMetadata;

  try {
    metadata = JSON.parse(
      await fs.readFile(metadataPath, 'utf8'),
    ) as BackupMetadata;
  } catch {
    throw Error('Invalid backup manifest. Restore blocked.');
  }

  if (
    !metadata ||
    metadata.version !== 1 ||
    !Array.isArray(metadata.files) ||
    typeof metadata.totalBytes !== 'number'
  ) {
    throw new Error('Backup metadata is invalid or unsupported.');
  }

  const unique = new Set<string>();
  for (const entry of metadata.files) {
    if (!entry || typeof entry.path !== 'string' || !entry.path ||
        !Number.isSafeInteger(entry.size) || entry.size < 0 ||
        typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256) ||
        unique.has(entry.path)) throw Error('Backup manifest contains invalid or duplicate entries.');
    unique.add(entry.path);
  }
  if (!Number.isSafeInteger(metadata.totalBytes) || metadata.totalBytes < 0) throw Error('Invalid backup size.');
  const actual = await buildBackupManifest(backupPath);

  if (
    actual.files.length !== metadata.files.length ||
    actual.totalBytes !== metadata.totalBytes
  ) {
    throw new Error('Backup integrity check failed: file count or size differs.');
  }

  const expected = new Map(
    metadata.files.map((file) => [file.path, file]),
  );

  for (const file of actual.files) {
    const recorded = expected.get(file.path);

    if (
      !recorded ||
      recorded.size !== file.size ||
      recorded.sha256 !== file.sha256
    ) {
      throw new Error(`Backup integrity check failed: ${file.path}`);
    }
  }
}

const manifestName='.doal-backup.json'
const excluded=(name:string)=>/^\.doal-(backups|recovery)$/i.test(name)
export async function directory(root:string,name:string){
 const target=path.join(root,name)
 await fs.mkdir(target).catch(error=>{if(error.code!=='EEXIST')throw error})
 if(!(await fs.lstat(target)).isDirectory())throw Error('Unsafe storage directory.')
 return target
}
export async function absent(target:string){
 try{await fs.lstat(target)}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return;throw error}
 throw Error('Destination already exists.')
}
export async function copyTree(source:string,target:string){
 await fs.cp(source,target,{recursive:true,force:false,errorOnExist:true,filter:async file=>{
   const stat=await fs.lstat(file)
   if(!stat.isFile()&&!stat.isDirectory())throw Error('Links and special files cannot be copied.')
   return true
 }})
}
export async function archive(server:string,target:string){
 const root=await directory(server,'.doal-recovery')
 const dest=path.join(root,randomUUID())
 await fs.mkdir(dest)
 await fs.rename(target,path.join(dest,path.basename(target)))
}
export async function snapshot(server:string,options?:{name?:string;description?:string;world?:string}){
 const root=await directory(server,'.doal-backups')
 const name='backup-'+randomUUID()
 const stage=path.join(root,'.pending-'+randomUUID())
 const world=options?.world
 if(world!==undefined){
  if(typeof world!=='string'||!/^[\w.-]{1,64}$/.test(world)||world==='.'||world==='..'||excluded(world)||!(await fs.lstat(path.join(server,world))).isDirectory()||!(await fs.lstat(path.join(server,world,'level.dat'))).isFile())throw Error('Choose an existing world.')
 }
 await fs.mkdir(stage)
 try{
   for(const entry of world?[world]:await fs.readdir(server)){
     if(excluded(entry))continue
     if(entry.toLowerCase()===manifestName)throw Error('A backup manifest already exists at the server root. Move it before creating a backup.')
     await copyTree(path.join(server,entry),path.join(stage,entry))
   }
   const manifest=await buildBackupManifest(stage)
   const metadata:BackupMetadata={version:1,createdAt:Date.now(),name:options?.name?.trim().slice(0,80)||name,description:options?.description?.trim().slice(0,500)||'',world,...manifest}
   await fs.writeFile(path.join(stage,manifestName),JSON.stringify(metadata),{flag:'wx'})
   await fs.rename(stage,path.join(root,name))
   return {ok:true,name,description:metadata.description,totalBytes:metadata.totalBytes,fileCount:metadata.files.length}
 }catch(error){await fs.rm(stage,{recursive:true,force:true}).catch(()=>{});throw error}
}

export async function retain(server:string,keep:number){
 if(!Number.isInteger(keep)||keep<1||keep>1000)throw Error('Keep between 1 and 1000 backups.');
 const root=await directory(server,'.doal-backups');
 const groups=new Map<string,{name:string;createdAt:number}[]>();
 for(const entry of await fs.readdir(root,{withFileTypes:true})){
  if(!entry.isDirectory()||!/^backup-[a-zA-Z0-9-]+$/.test(entry.name))continue;
  try{
   const target=await backupPath(server,entry.name); const manifest=path.join(target,'.doal-backup.json');
   if(!(await fs.lstat(manifest)).isFile())continue;
   const meta=JSON.parse(await fs.readFile(manifest,'utf8')) as BackupMetadata;
   if(meta.version!==1||!Number.isFinite(meta.createdAt)|| (meta.world!==undefined&&typeof meta.world!=='string'))continue;
   const key=meta.world===undefined?'full':'world:'+meta.world; const list=groups.get(key)??[];
   list.push({name:entry.name,createdAt:meta.createdAt});groups.set(key,list);
  }catch{continue}
 }
 let archived=0;
 for(const list of groups.values()){
  list.sort((a,b)=>b.createdAt-a.createdAt||a.name.localeCompare(b.name));
  if(list.length<=keep)continue;
  for(const item of list.slice(0,keep))await verifyBackupIntegrity(await backupPath(server,item.name));
  for(const item of list.slice(keep)){await archive(server,await backupPath(server,item.name));archived++}
 }
 return {ok:true,archived};
}

export async function backupPath(server:string,name:string){
 if(typeof name!=='string'||!/^backup-[a-zA-Z0-9-]+$/.test(name))throw Error('Invalid backup name.')
 const root=await directory(server,'.doal-backups')
 const target=path.join(root,name)
 if(!(await fs.lstat(target)).isDirectory()) throw Error('Unsafe backup directory.')
 return target
}
export async function restore(server:string,name:string){
 const source=await backupPath(server,name)
 await verifyBackupIntegrity(source)
 const names=(await fs.readdir(source)).filter(item=>item!==manifestName)
 if(!names.length||names.some(excluded))throw Error('Invalid backup contents.')
 const root=path.dirname(source)
 const staging=path.join(root,'.restore-'+randomUUID())
 const displaced=path.join(root,'.original-'+randomUUID())
 await fs.mkdir(staging)
 await fs.mkdir(displaced)
 const changed:{name:string;prior:boolean;published:boolean}[]=[]
 try{
   for(const entry of [...names,manifestName])await copyTree(path.join(source,entry),path.join(staging,entry))
   await verifyBackupIntegrity(staging)
   const safety=await snapshot(server,{name:'Before restore',description:'Recovery point before '+name})
   for(const entry of names){
     const current=path.join(server,entry)
     const change={name:entry,prior:false,published:false}
     changed.push(change)
     try{await fs.rename(current,path.join(displaced,entry));change.prior=true}
     catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}
     await fs.rename(path.join(staging,entry),current)
     change.published=true
   }
   return {ok:true,safety:safety.name}
 }catch(error){
   for(const change of changed.reverse()){
     const current=path.join(server,change.name)
     if(change.published)await fs.rename(current,path.join(staging,change.name))
     if(change.prior)await fs.rename(path.join(displaced,change.name),current)
   }
   throw error
 }finally{
   await fs.rm(staging,{recursive:true,force:true}).catch(()=>{})
   // Retain displaced originals, including external changes after the safety copy.
   await fs.rmdir(displaced).catch(()=>{})
 }
}
