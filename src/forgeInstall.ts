import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {installDownload} from './software';
import {coordinate,parseForgeVersions,type ForgeProvider} from './forgeCoordinates';
export {forgeLaunch} from './forgeCoordinates';
export async function forgeVersions(provider:ForgeProvider){
 const c=coordinate(provider,provider==='forge'?'1.20.1-47.1.0':'21.1.1');
 const r=await fetch(c.base+c.group+'/maven-metadata.xml',{signal:AbortSignal.timeout(30000),redirect:'error'});
 if(!r.ok)throw Error('Maven metadata unavailable: '+r.status);
 return parseForgeVersions(provider,await r.text());
}
export async function installForge(root:string,provider:ForgeProvider,version:string,java:string,log:(s:string)=>void){
 const c=coordinate(provider,version);
 // Never merge or overwrite an existing libraries tree. Use a fresh server directory.
 const existing=await fs.readdir(root);
 if(existing.some(n=>n.toLowerCase()==='libraries'||n.toLowerCase().endsWith('.jar')))throw Error('Forge/NeoForge installation currently requires a fresh server folder without JARs or libraries.');
 const stage=await fs.mkdtemp(path.join(root,'.doal-forge-'));
 const moved:string[]=[];
 let preserve=false;
 try{
  const hashResponse=await fetch(c.url+'.sha1',{signal:AbortSignal.timeout(30000),redirect:'error'});
  if(!hashResponse.ok)throw Error('Provider checksum unavailable.');
  const sha1=(await hashResponse.text()).trim().split(/\s+/)[0];
  if(!/^[a-f0-9]{40}$/i.test(sha1))throw Error('Invalid provider checksum.');
  const sizeBytes=await installDownload(stage,{fileName:c.fileName,sha1},await fetch(c.url,{signal:AbortSignal.timeout(180000),redirect:'error'}));
  await new Promise<void>((resolve,reject)=>{
   const child=spawn(java,['-jar',c.fileName,'--installServer'],{cwd:stage,windowsHide:true,stdio:['ignore','pipe','pipe']});
   const timer=setTimeout(()=>{child.kill();},15*60000);
   child.stdout.on('data',b=>log(String(b)));child.stderr.on('data',b=>log(String(b)));
   child.once('error',e=>{clearTimeout(timer);reject(e)});
   child.once('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('Installer failed: '+code))});
  });
  if(!(await fs.lstat(path.join(stage,c.args))).isFile())throw Error('Installer did not generate Windows launch arguments.');
  for(const name of ['libraries',c.fileName]){
   const target=path.join(root,name);
   try{await fs.lstat(target);throw Error('Destination already exists: '+name)}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
   await fs.rename(path.join(stage,name),target);moved.push(name);
  }
  return {ok:true,fileName:c.fileName,sizeBytes,checksumVerified:true,message:'Select this installer entry as startup software; DOAL uses its generated Windows launch arguments.'};
 }catch(e){try{for(const name of moved.reverse())await fs.rename(path.join(root,name),path.join(stage,name));}catch(rollback){preserve=true;throw Error('Installation rollback failed; preserved staging folder '+stage,{cause:rollback})}throw e}
 finally{if(!preserve)await fs.rm(stage,{recursive:true,force:true})}
}
