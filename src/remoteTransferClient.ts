import {dialog,type BrowserWindow} from 'electron';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {createArchive} from './safeArchive';
import {CHUNK,MAX_TRANSFER,MAX_EXPANDED,hashFile,chunkBytes,uploading,type TransferKind} from './remoteTransfers';
import type {RemoteClient} from './remoteTransport';
export type TransferProgress={stage:string;done:number;total:number};
export async function runClientTransfer(client:RemoteClient,window:BrowserWindow,id:string,kind:TransferKind,target:string,signal:AbortSignal,progress:(p:TransferProgress)=>void){
 let transfer:string|undefined;let staging:string|undefined;let partial:string|undefined;
 const check=()=>signal.throwIfAborted();const call=(action:string,...args:unknown[])=>client.call('remote:transfer-'+action,[id,kind,...args]);
 const notify=(stage:string,done=0,total=0)=>progress({stage,done,total});
 try{
  if(uploading(kind)){
   const folder=kind==='upload-folder'||kind==='import-world';const select=await dialog.showOpenDialog(window,{title:folder?'Choose local folder to upload':'Choose local file to upload',properties:[folder?'openDirectory':'openFile'],...(kind==='import-backup'?{filters:[{name:'DOAL compressed backup',extensions:['gz','tgz']}]}:{})});
   if(select.canceled||!select.filePaths[0])return {cancelled:true};check();let source=select.filePaths[0];
   if(folder){staging=await fs.mkdtemp(path.join(os.tmpdir(),'doal-client-'));const archive=path.join(staging,'folder.tar.gz');await createArchive(source,archive,(done,total)=>{check();notify('Preparing local archive',done,total);},true,MAX_EXPANDED);source=archive;}
   const info=await fs.lstat(source);if(!info.isFile()||info.size>MAX_TRANSFER)throw Error('Choose a regular file up to 512 MiB.');notify('Checking upload');const sha=await hashFile(source);check();
   const begin=await call('begin',target,info.size,sha) as {id:string;total:number};transfer=begin.id;if(begin.total!==info.size)throw Error('Invalid host transfer length.');
   const handle=await fs.open(source,'r');try{for(let offset=0;offset<info.size;){check();const bytes=Buffer.alloc(Math.min(CHUNK,info.size-offset));const {bytesRead}=await handle.read(bytes,0,bytes.length,offset);if(bytesRead!==bytes.length)throw Error('Source changed.');const ack=await call('write',transfer,offset,bytes.toString('base64')) as {offset:number;total:number};if(ack.offset!==offset+bytesRead)throw Error('Invalid upload acknowledgment.');offset=ack.offset;notify('Uploading',offset,info.size);}}finally{await handle.close();}
   check();notify('Verifying and publishing upload',info.size,info.size);const result=await call('finish',transfer);transfer=undefined;return result;
  }
  const basename=path.posix.basename(target.replace(/\\/g,'/')).replace(/[^a-zA-Z0-9._ -]/g,'_')||'download';const name=kind==='download-file'?basename:basename+'.tar.gz';
  const select=await dialog.showSaveDialog(window,{title:'Save download on this computer',defaultPath:name});if(select.canceled||!select.filePath)return {cancelled:true};check();const destination=select.filePath;
  try{await fs.lstat(destination);throw Error('Choose a new filename. Existing files are not overwritten.');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  notify('Preparing host download');const begin=await call('begin',target) as {id:string;total:number;sha:string};transfer=begin.id;if(!Number.isSafeInteger(begin.total)||begin.total<0||begin.total>MAX_TRANSFER||!(/^[a-f0-9]{64}$/.test(begin.sha)))throw Error('Invalid download metadata.');
  partial=path.join(path.dirname(destination),'.doal-transfer-'+randomUUID()+'.tmp');const handle=await fs.open(partial,'wx');const hash=createHash('sha256');try{for(let offset=0;offset<begin.total;){check();const chunk=await call('read',transfer,offset) as {data:string;offset:number;total:number};const bytes=chunkBytes(chunk.data);if(chunk.offset!==offset+bytes.length||chunk.offset>begin.total||chunk.total!==begin.total)throw Error('Invalid download chunk.');await handle.writeFile(bytes);hash.update(bytes);offset=chunk.offset;notify('Downloading',offset,begin.total);}}finally{await handle.close();}
  check();if(hash.digest('hex')!==begin.sha)throw Error('Download checksum mismatch.');await call('finish',transfer);transfer=undefined;check();await fs.link(partial,destination);return {ok:true,name:path.basename(destination)};
 }finally{if(transfer)await call('cancel',transfer).catch(()=>{});if(partial)await fs.rm(partial,{force:true});if(staging)await fs.rm(staging,{recursive:true,force:true});}
}
