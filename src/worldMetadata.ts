import fs from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
// Bounded read-only NBT decoder for Java Edition level.dat. Long values stay strings to preserve 64-bit seeds.
export type NbtValue=number|string|NbtValue[]|{[key:string]:NbtValue}|null;
export function decodeNbt(buf:Buffer,rootFields?:Map<string,{type:number;offset:number}>):NbtValue{
 let p=0,nodes=0;
 function take(n:number){if(!Number.isSafeInteger(n)||n<0||p+n>buf.length)throw Error('Truncated or invalid NBT.');const v=buf.subarray(p,p+n);p+=n;return v;}
 const u8=()=>take(1).readUInt8(),i32=()=>take(4).readInt32BE();
 const str=()=>take(take(2).readUInt16BE()).toString('utf8');
 function value(t:number,depth:number):NbtValue{
  if(depth>64||++nodes>1000000)throw Error('NBT nesting or entry limit exceeded.');
  switch(t){case 1:return take(1).readInt8();case 2:return take(2).readInt16BE();case 3:return i32();case 4:return take(8).readBigInt64BE().toString();case 5:return take(4).readFloatBE();case 6:return take(8).readDoubleBE();case 8:return str();
   case 7:case 11:case 12:{const count=i32();if(count<0)throw Error('Invalid NBT array.');const bytes=take(count*(t===7?1:t===11?4:8));return t===11&&count===3?[bytes.readInt32BE(0),bytes.readInt32BE(4),bytes.readInt32BE(8)]:null;}
   case 9:{const kind=u8(),count=i32();if(count<0||count>1000000||(kind===0&&count))throw Error('Invalid NBT list.');const list:NbtValue[]=[];for(let i=0;i<count;i++)list.push(value(kind,depth+1));return list;}
   case 10:{const obj:Record<string,NbtValue>=Object.create(null);for(;;){const kind=u8();if(kind===0)return obj;const key=str();if(Object.hasOwn(obj,key))throw Error('Duplicate NBT key.');if(depth===0)rootFields?.set(key,{type:kind,offset:p});obj[key]=value(kind,depth+1);}}
   default:throw Error('Unsupported NBT tag.');}
 }
 if(u8()!==10)throw Error('Expected compound NBT root.');str();const result=value(10,0);if(p!==buf.length)throw Error('Trailing NBT data.');return result;
}
function compound(v:NbtValue|undefined):Record<string,NbtValue>{return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}
export function levelMetadata(buf:Buffer){
 const root=compound(decodeNbt(buf));const data=compound(root.Data);const settings=compound(data.WorldGenSettings);const version=compound(data.Version);
 const seed=settings.seed??data.RandomSeed;
 return {seed:typeof seed==='string'&&/^-?\d+$/.test(seed)?seed:undefined,levelName:typeof data.LevelName==='string'?data.LevelName:undefined,version:typeof version.Name==='string'?version.Name:undefined,dataVersion:typeof data.DataVersion==='number'?data.DataVersion:undefined,lastPlayed:typeof data.LastPlayed==='string'&&Number.isSafeInteger(Number(data.LastPlayed))?Number(data.LastPlayed):undefined,gameType:typeof data.GameType==='number'?data.GameType:undefined,hardcore:data.hardcore===1};
}
export async function readLevelMetadata(file:string){const stat=await fs.lstat(file);if(!stat.isFile()||stat.size>16*1024*1024)throw Error('Unsupported level.dat file.');return levelMetadata(gunzipSync(await fs.readFile(file),{maxOutputLength:64*1024*1024}));}

export function playerMetadata(buf:Buffer){
 const data=compound(decodeNbt(buf));
 const health=typeof data.Health==='number'&&Number.isFinite(data.Health)?data.Health:undefined;
 return {health,lastDeath:deathPosition(buf),food:typeof data.foodLevel==='number'?data.foodLevel:undefined};
}
function deathPosition(buf:Buffer){
 const data=compound(decodeNbt(buf));const death=compound(data.LastDeathLocation);const pos=death.pos;
 if(typeof death.dimension!=='string'||!/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(death.dimension)||death.dimension.length>128||!Array.isArray(pos)||pos.length!==3||!pos.every(v=>typeof v==='number'&&Number.isSafeInteger(v)&&Math.abs(v)<=30000000))return undefined;
 return {dimension:death.dimension,x:pos[0] as number,y:pos[1] as number,z:pos[2] as number};
}
export function healPlayerData(compressed:Buffer){
 const raw=gunzipSync(compressed,{maxOutputLength:64*1024*1024});const fields=new Map<string,{type:number;offset:number}>();const data=compound(decodeNbt(raw,fields));const h=fields.get('Health');
 if(!h||h.type!==5||typeof data.Health!=='number'||!Number.isFinite(data.Health)||data.Health<=0)throw Error('Saved player is dead or has unsupported health data; offline healing is not safe.');
 const attrs=Array.isArray(data.attributes)?data.attributes:Array.isArray(data.Attributes)?data.Attributes:[];
 const maxAttr=attrs.map(compound).find(a=>['minecraft:max_health','minecraft:generic.max_health','generic.max_health'].includes(String(a.id??a.Name)));
 const max=maxAttr?.base??maxAttr?.Base;
 // Do not guess custom/modded health maxima or modify a player with active health modifiers.
 if(maxAttr&&(Array.isArray(maxAttr.modifiers)&&maxAttr.modifiers.length||Array.isArray(maxAttr.Modifiers)&&maxAttr.Modifiers.length))throw Error('Custom health modifiers require a live Companion.');
 if(maxAttr&&(typeof max!=='number'||!Number.isFinite(max)||max<=0||max>1024))throw Error('Unsupported maximum health.');
 const target=typeof max==='number'&&Number.isFinite(max)&&max>0&&max<=1024?Math.min(max,20):20;
 if(data.Health>=target)throw Error('Player already has at least the supported healing target.');
 const output=Buffer.from(raw);output.writeFloatBE(target,h.offset);return {bytes:gzipSync(output),before:data.Health,after:target};
}
export async function readPlayerMetadata(file:string){const stat=await fs.lstat(file);if(!stat.isFile()||stat.size>16*1024*1024)throw Error('Unsupported player data.');return {...playerMetadata(gunzipSync(await fs.readFile(file),{maxOutputLength:64*1024*1024})),savedAt:stat.mtimeMs};}
