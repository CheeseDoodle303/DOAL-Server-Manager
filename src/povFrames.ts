export type SharedFrame={serverId:string;dataUrl:string;updatedAt:number;playerUuid:string;playerName:string;kind:'client'};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
// JPEG header walk: restrict both encoded bytes and decoded dimensions, and reject malformed lengths.
export function validClientJpeg(value:unknown){
 if(typeof value!=='string'||value.length>37500||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return false;
 const encoded=value.slice(23);const b=Buffer.from(encoded,'base64');
 if(b.length<12||b.length>28000||b.toString('base64')!==encoded||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)return false;
 let offset=2;while(offset+4<=b.length){
  if(b[offset++]!==255)return false;while(offset<b.length&&b[offset]===255)offset++;
  const marker=b[offset++];if(marker===0xda||marker===0xd9)return false;
  if(offset+2>b.length)return false;const len=b.readUInt16BE(offset);if(len<2||offset+len>b.length)return false;
  if([0xc0,0xc1,0xc2].includes(marker)){
   if(len<8||b[offset+2]!==8)return false;const h=b.readUInt16BE(offset+3),w=b.readUInt16BE(offset+5);return w>0&&w<=320&&h>0&&h<=240;
  }
  offset+=len;
 }
 return false;
}
export class SharedFrames {
 private frames=new Map<string,SharedFrame>();
 private prune(now:number){for(const [key,f] of this.frames)if(now-f.updatedAt>=3000)this.frames.delete(key)}
 put(serverId:string,playerUuid:string,playerName:string,dataUrl:string,now=Date.now()){
  if(!uuid.test(playerUuid)||!/^[A-Za-z0-9_]{1,16}$/.test(playerName)||!validClientJpeg(dataUrl))throw Error('Invalid client game-view frame.');
  this.prune(now);const key=serverId+'\0'+playerUuid.toLowerCase(),prior=this.frames.get(key);
  if(prior&&now-prior.updatedAt<600)throw Error('Frame rate limit.');
  if(!prior&&(this.frames.size>=128||[...this.frames.values()].filter(f=>f.serverId===serverId).length>=8))throw Error('Too many active game-view streams.');
  this.frames.set(key,{serverId,playerUuid,playerName,dataUrl,updatedAt:now,kind:'client'});
 }
 get(serverId:string,playerUuid:string,now=Date.now()){this.prune(now);return this.frames.get(serverId+'\0'+playerUuid.toLowerCase())??null}
 revoke(serverId:string,playerUuid:string){
  if(!uuid.test(playerUuid))throw Error('Invalid player identifier.');
  this.frames.delete(serverId+'\0'+playerUuid.toLowerCase());
 }
 clear(serverId:string){for(const [key,f] of this.frames)if(f.serverId===serverId)this.frames.delete(key)}
}
