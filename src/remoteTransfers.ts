import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
export const MAX_TRANSFER=512*1024*1024;
export const MAX_EXPANDED=1024*1024*1024;
export const CHUNK=1024*1024;
const IDLE=10*60000;
export const transferKinds=['upload-file','upload-folder','import-world','import-backup','download-file','download-folder','export-world','export-backup'] as const;
export type TransferKind=typeof transferKinds[number];
export const uploading=(kind:TransferKind)=>kind.startsWith('upload')||kind.startsWith('import');
export const validKind=(k:unknown):k is TransferKind=>typeof k==='string'&&(transferKinds as readonly string[]).includes(k);
export type TransferScope={device:string;server:string;kind:TransferKind};
type Entry=TransferScope&{id:string;dir:string;file:string;target:string;size:number;offset:number;sha?:string;expires:number;busy:boolean;cancelled:boolean};
const scopeMatch=(a:TransferScope,b:TransferScope)=>a.device===b.device&&a.server===b.server&&a.kind===b.kind;
export async function hashFile(file:string){const hash=createHash('sha256');for await(const data of createReadStream(file))hash.update(data);return hash.digest('hex');}
function sizeOf(n:unknown):number{if(typeof n!=='number'||!Number.isSafeInteger(n)||n<0||n>MAX_TRANSFER)throw Error('Transfer exceeds the 512 MiB limit.');return n;}
export function chunkBytes(data:unknown){if(typeof data!=='string'||data.length>Math.ceil(CHUNK/3)*4||!(/^[A-Za-z0-9+/]*={0,2}$/.test(data)))throw Error('Invalid transfer chunk.');const b=Buffer.from(data,'base64');if(!b.length||b.length>CHUNK||b.toString('base64')!==data)throw Error('Invalid transfer chunk.');return b;}
export class RemoteTransfers{
 private entries=new Map<string,Entry>();
 get active(){return this.entries.size>0;}
 private root:string;
 constructor(root=os.tmpdir()){this.root=root;}
 async sweep(){for(const e of [...this.entries.values()])if(e.expires<Date.now()&&!e.busy)await this.drop(e);}
 private async drop(e:Entry){e.cancelled=true;this.entries.delete(e.id);if(!e.busy)await fs.rm(e.dir,{recursive:true,force:true}).catch(()=>{});}
 async revoke(device:string){for(const e of [...this.entries.values()])if(e.device===device)await this.drop(e);}
 private async release(e:Entry){e.busy=false;if(e.cancelled)await fs.rm(e.dir,{recursive:true,force:true}).catch(()=>{});}
 private get(scope:TransferScope,id:unknown){const e=typeof id==='string'?this.entries.get(id):undefined;if(!e||!scopeMatch(e,scope)||e.cancelled||e.expires<Date.now()||e.busy)throw Error('Transfer unavailable or expired.');e.expires=Date.now()+IDLE;return e;}
 private async allocate(scope:TransferScope,target:string,size:number){await this.sweep();if(this.entries.size>=4||[...this.entries.values()].some(e=>e.device===scope.device))throw Error('Transfer limit reached. Finish or cancel the existing transfer.');const dir=await fs.mkdtemp(path.join(this.root,'doal-remote-'));const e:Entry={...scope,id:randomUUID(),dir,file:path.join(dir,'payload'),target,size,offset:0,expires:Date.now()+IDLE,busy:true,cancelled:false};if(this.entries.size>=4||[...this.entries.values()].some(x=>x.device===scope.device)){await fs.rm(dir,{recursive:true,force:true});throw Error('Transfer limit reached.');}this.entries.set(e.id,e);return e;}
 async beginUpload(scope:TransferScope,target:string,size:unknown,sha:unknown){if(!uploading(scope.kind)||typeof sha!=='string'||!(/^[a-f0-9]{64}$/.test(sha)))throw Error('Invalid upload metadata.');const e=await this.allocate(scope,target,sizeOf(size));try{e.sha=sha;await fs.writeFile(e.file,'',{flag:'wx',mode:0o600});if(e.cancelled)throw Error('Transfer cancelled.');return {id:e.id,total:e.size,offset:0};}catch(x){await this.drop(e);throw x;}finally{await this.release(e);}}
 async beginDownload(scope:TransferScope,target:string,prepare:(file:string)=>Promise<void>){if(uploading(scope.kind))throw Error('Invalid download mode.');const e=await this.allocate(scope,target,0);try{await prepare(e.file);const info=await fs.lstat(e.file);if(!info.isFile())throw Error('Invalid prepared file.');e.size=sizeOf(info.size);e.sha=await hashFile(e.file);if(e.cancelled)throw Error('Transfer cancelled.');return {id:e.id,total:e.size,sha:e.sha};}catch(x){await this.drop(e);throw x;}finally{await this.release(e);}}
 async write(scope:TransferScope,id:unknown,offset:unknown,data:unknown){const e=this.get(scope,id);if(!uploading(e.kind)||offset!==e.offset)throw Error('Invalid upload offset.');const bytes=chunkBytes(data);if(e.offset+bytes.length>e.size)throw Error('Upload exceeds declared length.');e.busy=true;try{await fs.appendFile(e.file,bytes);e.offset+=bytes.length;if(e.cancelled)throw Error('Transfer cancelled.');return {offset:e.offset,total:e.size};}catch(x){await this.drop(e);throw x;}finally{await this.release(e);}}
 async read(scope:TransferScope,id:unknown,offset:unknown){const e=this.get(scope,id);if(uploading(e.kind)||typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0||offset>=e.size)throw Error('Invalid download offset.');e.busy=true;try{const handle=await fs.open(e.file,'r');try{const bytes=Buffer.alloc(Math.min(CHUNK,e.size-offset));const {bytesRead}=await handle.read(bytes,0,bytes.length,offset);if(bytesRead!==bytes.length||e.cancelled)throw Error('Transfer changed.');return {data:bytes.toString('base64'),offset:offset+bytesRead,total:e.size};}finally{await handle.close();}}finally{await this.release(e);}}
 async finish(scope:TransferScope,id:unknown,publish:(file:string,target:string,valid:()=>boolean)=>Promise<unknown>){const e=this.get(scope,id);e.busy=true;try{if(!uploading(e.kind))return {ok:true};if(e.offset!==e.size||await hashFile(e.file)!==e.sha||e.cancelled)throw Error('Upload checksum or length mismatch.');return await publish(e.file,e.target,()=>!e.cancelled);}finally{await this.drop(e);await this.release(e);}}
 async cancel(scope:TransferScope,id:unknown){const e=this.get(scope,id);await this.drop(e);return {ok:true};}
}
