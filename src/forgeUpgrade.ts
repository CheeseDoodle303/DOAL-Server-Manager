import fs from 'node:fs/promises';
import path from 'node:path';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {coordinate,type ForgeProvider} from './forgeCoordinates.ts';

export function loaderMinecraft(provider:ForgeProvider,version:string){
  coordinate(provider,version);
  if(provider==='forge')return version.split('-')[0];
  const [minor,patch]=version.split('.').map(Number);
  if(minor<20||minor>21||(minor===20&&patch<2))throw Error('Cannot determine Minecraft version for this NeoForge coordinate.');
  return `1.${minor}${patch?'.'+patch:''}`;
}
export function loaderUpgradeSource(provider:ForgeProvider,previous:string|undefined,next:string){
  const match=previous?.match(/^(forge|neoforge)-(.+)-installer\.jar$/);
  if(!match||match[1]!==provider)throw Error('Select an existing installer of the same loader before upgrading.');
  const prior=loaderMinecraft(provider,match[2]);const target=loaderMinecraft(provider,next);
  if(prior!==target)throw Error('Loader upgrades currently require the same Minecraft version. Cross-version worlds and mods need a separate migration.');
  if(match[2]===next)throw Error('That loader version is already active.');
  return coordinate(provider,match[2]);
}
async function stat(p:string){try{return await fs.lstat(p)}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return undefined;throw e}}
async function digest(p:string){const h=createHash('sha256');for await(const chunk of createReadStream(p))h.update(chunk);return h.digest('hex')}
/** Stage an installer independently. Never replace existing files; identical shared libraries are reused. */
export async function publishLoaderUpgrade<T>(root:string,provider:ForgeProvider,version:string,install:(stage:string)=>Promise<T>,commit:()=>Promise<void>){
  const c=coordinate(provider,version);
  const rootInfo=await fs.lstat(root);if(!rootInfo.isDirectory()||rootInfo.isSymbolicLink())throw Error('Unsafe server root.');
  const stage=await fs.mkdtemp(path.join(root,'.doal-loader-upgrade-'));
  const files:{source:string;target:string}[]=[];const dirs:string[]=[];
  const added:string[]=[];const created:string[]=[];
  let preserve=false;
  async function inspect(relative:string){
    const source=path.join(stage,relative),target=path.join(root,relative);
    const src=await fs.lstat(source),dst=await stat(target);
    if(src.isSymbolicLink()||dst?.isSymbolicLink())throw Error('Unsafe linked loader entry: '+relative);
    if(src.isDirectory()){
      if(dst&&!dst.isDirectory())throw Error('Loader directory collision: '+relative);
      if(!dst)dirs.push(target);
      for(const n of await fs.readdir(source))await inspect(path.join(relative,n));
    }else if(src.isFile()){
      if(dst){if(!dst.isFile()||src.size!==dst.size||await digest(source)!==await digest(target))throw Error('Conflicting loader library: '+relative);}
      else files.push({source,target});
    }else throw Error('Unsupported loader entry: '+relative);
  }
  try{
    if(await stat(path.join(root,c.fileName)))throw Error('Target loader installer already exists.');
    const result=await install(stage);
    const args=await fs.lstat(path.join(stage,c.args));if(!args.isFile()||args.isSymbolicLink())throw Error('Missing generated launcher arguments.');
    await inspect('libraries');await inspect(c.fileName);
    for(const dir of dirs){await fs.mkdir(dir);created.push(dir)}
    for(const file of files){await fs.copyFile(file.source,file.target,fs.constants.COPYFILE_EXCL);added.push(file.target)}
    await commit();return result;
  }catch(error){
    try{for(const f of added.reverse())await fs.unlink(f);for(const d of created.reverse())await fs.rmdir(d)}
    catch(rollback){preserve=true;throw Error('Loader upgrade rollback needs manual recovery. Staging retained at '+stage,{cause:rollback})}
    throw error;
  }finally{if(!preserve)await fs.rm(stage,{recursive:true,force:true}).catch(()=>{})}
}
