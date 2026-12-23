import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createArchive,extractArchive} from './safeArchive.ts';
import {verifyBackupIntegrity,backupPath,directory,restore,absent,type BackupMetadata} from './storage.ts';
export type ArchiveRecord={name:string;file:string;sha256:string;displayName:string;createdAt:number;description:string;world?:string;totalBytes:number;fileCount:number;compressedBytes:number};
async function digest(file:string){const info=await fs.lstat(file);if(!info.isFile())throw Error('Backup archive unavailable.');const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest('hex');}
export async function importBackupArchive(server:string,archive:string,maxBytes?:number,permitted:()=>boolean=()=>true){
 const root=await directory(server,'.doal-backups');const stage=path.join(root,'.import-'+randomUUID());const name='backup-'+randomUUID();
 try{await extractArchive(archive,stage,undefined,maxBytes);await verifyBackupIntegrity(stage);const names=await fs.readdir(stage);if(names.some(n=>/^\.doal-(backups|recovery)$/i.test(n)))throw Error('Reserved backup contents.');if(!permitted())throw Error('Permission changed before backup publication.');await fs.rename(stage,path.join(root,name));return {ok:true,name};}finally{await fs.rm(stage,{recursive:true,force:true});}
}
export async function compressedCopy(server:string,name:string,destination:string,maxBytes?:number):Promise<ArchiveRecord>{
 const source=await backupPath(server,name);await verifyBackupIntegrity(source);const target=path.join(destination,name+'.tar.gz');await absent(target);
 const stage=path.join(path.dirname(source),'.verify-'+randomUUID());const temp=target+'.'+randomUUID()+'.tmp';
 try{
  await createArchive(source,temp,undefined,true,maxBytes);await extractArchive(temp,stage,undefined,maxBytes);await verifyBackupIntegrity(stage);
  const metadata=JSON.parse(await fs.readFile(path.join(stage,'.doal-backup.json'),'utf8')) as BackupMetadata;
  const sha256=await digest(temp);const compressedBytes=(await fs.stat(temp)).size;
  await fs.link(temp,target);
  return {name,file:target,sha256,displayName:metadata.name,createdAt:metadata.createdAt,description:metadata.description,world:metadata.world,totalBytes:metadata.totalBytes,fileCount:metadata.files.length,compressedBytes};
 }finally{await fs.rm(stage,{recursive:true,force:true});await fs.rm(temp,{force:true});}
}
export async function checkArchive(server:string,record:ArchiveRecord,maxBytes?:number){
 if(await digest(record.file)!==record.sha256)throw Error('Compressed backup checksum mismatch.');
 const root=await directory(server,'.doal-backups');const stage=path.join(root,'.verify-'+randomUUID());
 try{await extractArchive(record.file,stage,undefined,maxBytes);await verifyBackupIntegrity(stage);}finally{await fs.rm(stage,{recursive:true,force:true});}
}
export async function restoreArchive(server:string,record:ArchiveRecord){
 if(await digest(record.file)!==record.sha256)throw Error('Compressed backup checksum mismatch.');
 const result=await importBackupArchive(server,record.file);
 try{return await restore(server,result.name);}finally{await fs.rm(await backupPath(server,result.name),{recursive:true,force:true});}
}
