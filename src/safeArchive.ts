import fs from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createGzip,createGunzip} from 'node:zlib';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
export type Progress=(done:number,total:number)=>void;
type Entry={file:string;name:string;size:number;directory:boolean};
const limit=128*1024**3;
const entriesLimit=250000;
export function safeName(name:string){
 const parts=name.replace(/\/$/,'').split('/');
 if(!name||name.length>1024||parts.some(p=>!p||p==='.'||p==='..'||/[\\:<>"|?*\x00-\x1f]/.test(p)||/[. ]$/.test(p)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)))throw Error('Unsafe archive entry: '+name);
 return parts.join('/');
}
async function tree(source:string,rootName='',maxBytes=limit){
 const entries:Entry[]=[];let total=0;
 async function walk(file:string,name:string){
  const stat=await fs.lstat(file);if(!stat.isFile()&&!stat.isDirectory())throw Error('Links and special files are not supported.');
  if(name){safeName(name);entries.push({file,name,size:stat.isFile()?stat.size:0,directory:stat.isDirectory()});}
  total+=stat.isFile()?stat.size:0;
  if(entries.length>entriesLimit||total>maxBytes)throw Error('Archive/transfer size limit exceeded.');
  if(stat.isDirectory())for(const child of await fs.readdir(file))await walk(path.join(file,child),name?name+'/'+child:child);
 }
 await walk(source,rootName);return {entries,total};
}
async function checkAbsent(file:string){try{await fs.lstat(file);throw Error('Destination already exists.');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}}
function header(e:Entry){
 const b=Buffer.alloc(512);let name=e.name;let prefix='';
 if(Buffer.byteLength(name)>100){const candidates=name.split('/');for(let i=1;i<candidates.length;i++){const p=candidates.slice(0,i).join('/'),n=candidates.slice(i).join('/');if(Buffer.byteLength(p)<=155&&Buffer.byteLength(n)<=100){prefix=p;name=n;break;}}}
 if(Buffer.byteLength(name)>100)throw Error('Path too long for portable tar: '+e.name);
 const oct=(v:number,len:number)=>{const s=v.toString(8);if(s.length>=len)throw Error('Tar field too large.');return s.padStart(len-1,'0')+'\0';};
 b.write(name,0,100);b.write(oct(e.directory?0o755:0o644,8),100);b.write(oct(0,8),108);b.write(oct(0,8),116);b.write(oct(e.size,12),124);b.write(oct(Math.floor(Date.now()/1000),12),136);b.fill(32,148,156);b.write(e.directory?'5':'0',156);b.write('ustar\0',257);b.write('00',263);b.write(prefix,345,155);b.write(b.reduce((s,v)=>s+v,0).toString(8).padStart(6,'0')+'\0 ',148,8);return b;
}
export async function createArchive(source:string,destination:string,progress:Progress=()=>{},contents=false,maxBytes=limit){
 await checkAbsent(destination);const {entries,total}=await tree(source,contents?'':path.basename(source),maxBytes);
 const temp=destination+'.'+randomUUID()+'.tmp';let done=0;
 async function* blocks(){progress(0,total);for(const e of entries){yield header(e);if(!e.directory){let count=0;for await(const chunk of createReadStream(e.file)){count+=chunk.length;done+=chunk.length;progress(done,total);yield chunk;}if(count!==e.size)throw Error('Source changed during archive creation.');const pad=(512-e.size%512)%512;if(pad)yield Buffer.alloc(pad);}}yield Buffer.alloc(1024);}
 try{await pipeline(Readable.from(blocks()),createGzip({chunkSize:65536}),createWriteStream(temp,{flags:'wx'}));await fs.link(temp,destination);}finally{await fs.rm(temp,{force:true});}
}
// Strict portable ustar reader. Does not accept links, devices, PAX overrides or GNU long-name records.
export async function extractArchive(archive:string,destination:string,progress:Progress=()=>{},maxBytes=limit){
 if(!(await fs.lstat(archive)).isFile())throw Error('Choose a regular archive file.');
 await checkAbsent(destination);await fs.mkdir(destination);const input=createReadStream(archive);const gunzip=createGunzip({chunkSize:65536});input.on('error',e=>gunzip.destroy(e));input.pipe(gunzip);const iterator=gunzip[Symbol.asyncIterator]();let pending:Buffer=Buffer.alloc(0),done=0,count=0;const seen=new Set<string>();
 async function take(n:number){while(pending.length<n){const next=await iterator.next();if(next.done)throw Error('Truncated archive.');pending=pending.length?Buffer.concat([pending,next.value]):next.value;}const out=pending.subarray(0,n);pending=pending.subarray(n);return out;}
 function field(b:Buffer,a:number,n:number){return b.subarray(a,a+n).toString('utf8').split('\0')[0].trimEnd();}
 function octal(b:Buffer,a:number,n:number){const v=field(b,a,n).trim();if(!/^[0-7]+$/.test(v))throw Error('Invalid tar numeric field.');return parseInt(v,8);}
 try{
  for(;;){const b=await take(512);if(b.every(v=>v===0)){if(!(await take(512)).every(v=>v===0))throw Error('Invalid tar end.');if(pending.some(v=>v!==0))throw Error('Unexpected data after archive.');let trailing=pending.length;for await(const tail of { [Symbol.asyncIterator]:()=>iterator }){trailing+=tail.length;if(trailing>1024*1024||tail.some((v:number)=>v!==0))throw Error('Unexpected data after archive.');}break;}
   if(++count>entriesLimit)throw Error('Too many archive entries.');const check=octal(b,148,8);const sum=b.reduce((s,v,i)=>s+(i>=148&&i<156?32:v),0);if(check!==sum)throw Error('Invalid tar checksum.');
   const type=b[156];const directory=type===53;if(!directory&&type!==48&&type!==0)throw Error('Unsupported archive entry type (links and extensions are blocked).');const prefix=field(b,345,155);const raw=(prefix?prefix+'/':'')+field(b,0,100);const size=octal(b,124,12);if(directory&&size)throw Error('Invalid directory entry.');
   // BSD tar writes a leading ./ and a root directory header for directory exports.
   if(directory&&(raw==='.'||raw==='./'))continue;
   const name=safeName(raw.startsWith('./')?raw.slice(2):raw);const key=name.toLowerCase();if(seen.has(key))throw Error('Duplicate archive entry.');seen.add(key);if(done+size>maxBytes)throw Error('Archive exceeds extraction limit.');const target=path.join(destination,...name.split('/'));
   if(directory){await fs.mkdir(target,{recursive:true});continue;}
   await fs.mkdir(path.dirname(target),{recursive:true});const handle=await fs.open(target,'wx');try{let left=size;while(left){const chunk=await take(Math.min(left,65536));await handle.writeFile(chunk);left-=chunk.length;done+=chunk.length;progress(done,0);}}finally{await handle.close();}const pad=(512-size%512)%512;if(pad)await take(pad);
  }
 }catch(e){input.destroy();gunzip.destroy();await fs.rm(destination,{recursive:true,force:true});throw e;}finally{input.destroy();gunzip.destroy();}
}
export async function copyWithProgress(source:string,target:string,progress:Progress){
 const stat=await fs.lstat(source);if(!stat.isDirectory()&&!stat.isFile())throw Error('Unsupported source.');
 const {entries,total}=await tree(source,stat.isDirectory()?'':path.basename(source));let done=0;progress(0,total);
 if(stat.isDirectory())await fs.mkdir(target);
 for(const e of entries){const dest=stat.isDirectory()?path.join(target,...e.name.split('/')):target;if(e.directory){await fs.mkdir(dest);continue;}let count=0;async function* copy(){for await(const chunk of createReadStream(e.file)){done+=chunk.length;count+=chunk.length;progress(done,total);yield chunk;}}await pipeline(Readable.from(copy()),createWriteStream(dest,{flags:'wx'}));if(count!==e.size)throw Error('Source changed during transfer.');}
 progress(total,total);
}
