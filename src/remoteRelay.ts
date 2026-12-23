import {connect as tlsConnect,type TLSSocket,type ConnectionOptions} from 'node:tls';
import {connect as netConnect,type Socket} from 'node:net';
import {createHash,randomBytes} from 'node:crypto';
export type RelayEndpoint={host:string;port:number;route:string};
export type RelayRegistration=RelayEndpoint&{secret:string};
export type RelayTrust=Pick<ConnectionOptions,'ca'|'servername'>; // test injection only; production uses normal system CA verification
const hex=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function relayHost(value:unknown):value is string{return typeof value==='string'&&value.length<=253&&/^[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?$/.test(value)&&!value.includes('..');}
export const relayRoute=(secret:string)=>createHash('sha256').update(secret,'utf8').digest('hex');
export function relayEndpoint(raw:unknown):raw is RelayEndpoint{if(!raw||typeof raw!=='object')return false;const x=raw as RelayEndpoint;return relayHost(x.host)&&Number.isInteger(x.port)&&x.port>=1&&x.port<=65535&&hex(x.route);}
export function relayRegistration(raw:unknown):raw is RelayRegistration{return relayEndpoint(raw)&&hex((raw as RelayRegistration).secret)&&relayRoute((raw as RelayRegistration).secret)===raw.route;}
export function createRegistration(host:unknown,port:unknown,old?:RelayRegistration):RelayRegistration{const secret=old?.secret??randomBytes(32).toString('hex');const result={host,port,route:relayRoute(secret),secret};if(!relayRegistration(result))throw Error('Invalid relay DNS name or port.');return result;}
// Never return registration credentials to the renderer or clients.
export const publicRelay=(x:RelayRegistration):RelayEndpoint=>({host:x.host,port:x.port,route:x.route});
function line(socket:Socket,timeout=10000):Promise<string>{return new Promise((resolve,reject)=>{let b=Buffer.alloc(0);const timer=setTimeout(()=>fail(Error('Relay handshake timed out.')),timeout);timer.unref();const clean=()=>{clearTimeout(timer);socket.off('data',data);socket.off('error',fail);socket.off('close',closed);};const fail=(e:Error)=>{clean();reject(e);};const closed=()=>fail(Error('Relay disconnected.'));const data=(chunk:Buffer)=>{b=Buffer.concat([b,chunk]);const at=b.indexOf(10);if(at<0&&b.length>256||at>256){fail(Error('Invalid relay handshake.'));return;}if(at<0)return;socket.pause();clean();if(b.length>at+1)socket.unshift(b.subarray(at+1));resolve(b.subarray(0,at).toString('ascii'));};socket.on('data',data);socket.once('error',fail);socket.once('close',closed);socket.resume();});}
export function waitForTls(socket:TLSSocket,message:string,signal?:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  const timer=setTimeout(()=>fail(Error(message)),10000);
  timer.unref();
  const cleanup=()=>{
   clearTimeout(timer);
   socket.off('secureConnect',ready);
   socket.off('close',closed);
   socket.off('error',fail);
   signal?.removeEventListener('abort',abort);
  };
  const ready=()=>{cleanup();resolve();};
  const fail=(error:Error)=>{cleanup();socket.destroy();reject(error);};
  const closed=()=>fail(Error('TLS connection closed.'));
  const abort=()=>fail(Error('Connection cancelled.'));
  socket.once('secureConnect',ready);
  socket.once('close',closed);
  socket.once('error',fail);
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted)abort();
 });
}
async function dial(endpoint:RelayEndpoint,trust?:RelayTrust,signal?:AbortSignal):Promise<TLSSocket>{
 if(!relayEndpoint(endpoint))throw Error('Invalid relay endpoint.');
 signal?.throwIfAborted();
 const socket=tlsConnect({host:endpoint.host,port:endpoint.port,servername:endpoint.host,minVersion:'TLSv1.2',rejectUnauthorized:true,...trust});
 socket.on('error',()=>{});
 await waitForTls(socket,'Relay connection timed out.',signal);
 return socket;
}
export async function connectRelay(endpoint:RelayEndpoint,trust?:RelayTrust,signal?:AbortSignal){
 const socket=await dial(endpoint,trust,signal);
 const abort=()=>socket.destroy();
 signal?.addEventListener('abort',abort,{once:true});
 try{
  signal?.throwIfAborted();
  socket.write('CLIENT '+endpoint.route+'\n');
  const reply=await line(socket);
  signal?.throwIfAborted();
  if(reply!=='GO')throw Error(reply==='OFFLINE'?'Host is offline or busy.':'Relay connection rejected.');
  return socket;
 }catch(e){socket.destroy();throw e;}
 finally{signal?.removeEventListener('abort',abort);}
}
// Each outbound slot forwards one opaque inner TLS connection. A connection can carry several requests.
export class RelayPool{
 private slots=new Set<Socket>();private waiting=0;private ready=0;private active=0;private retry?:ReturnType<typeof setTimeout>;private generation=0;private running=false;private lastError='';private lifecycle?:AbortController;
 private registration:RelayRegistration;private target:{address:string;port:number};private trust?:RelayTrust;
 constructor(registration:RelayRegistration,target:{address:string;port:number},trust?:RelayTrust){if(!relayRegistration(registration))throw Error('Invalid relay registration.');this.registration=registration;this.target=target;this.trust=trust;}
 state(){return {ready:this.ready>0,waiting:this.ready,active:this.active,error:this.lastError};}
 start(){if(this.running)return;this.running=true;this.lifecycle=new AbortController();this.fill();}
 stop(){this.running=false;this.generation++;this.lifecycle?.abort();this.lifecycle=undefined;if(this.retry)clearTimeout(this.retry);this.retry=undefined;for(const socket of this.slots)socket.destroy();this.slots.clear();this.waiting=0;this.ready=0;this.active=0;}
 private fill(){if(!this.running||this.retry)return;const gen=this.generation;while(this.waiting<6&&this.waiting+this.active<24){this.waiting++;void this.slot(gen);}}
 private later(){if(!this.running||this.retry)return;this.retry=setTimeout(()=>{this.retry=undefined;this.fill();},2000+Math.floor(Math.random()*1000));this.retry.unref();}
 private async slot(gen:number){let remote:TLSSocket|undefined,local:Socket|undefined,joined=false,failed=false,registered=false;try{
  remote=await dial(this.registration,this.trust,this.lifecycle?.signal);if(gen!==this.generation)return;this.slots.add(remote);remote.write('HOST '+this.registration.secret+'\n');if(await line(remote)!=='READY')throw Error('Relay registration rejected.');if(gen!==this.generation)return;this.lastError='';this.ready++;registered=true;
  if(await line(remote,100000)!=='GO')throw Error('Relay slot closed.');if(gen!==this.generation)return;this.waiting--;this.ready--;registered=false;this.active++;joined=true;this.fill();
  local=netConnect({host:this.target.address,port:this.target.port});this.slots.add(local);local.on('error',()=>remote?.destroy());remote.on('error',()=>local?.destroy());local.on('close',()=>remote?.destroy());remote.on('close',()=>local?.destroy());
  await new Promise<void>((resolve,reject)=>{local!.once('connect',resolve);local!.once('error',reject);local!.once('close',()=>reject(Error('Local host closed.')));});if(gen!==this.generation)return;
  await new Promise<void>(resolve=>{remote!.once('close',resolve);local!.once('close',resolve);remote!.pipe(local!);local!.pipe(remote!);});
 }catch(e){failed=true;if(gen===this.generation)this.lastError=e instanceof Error?e.message:'Relay unavailable.';}
 finally{remote?.destroy();local?.destroy();if(remote)this.slots.delete(remote);if(local)this.slots.delete(local);if(gen===this.generation){if(registered)this.ready--;if(joined)this.active--;else this.waiting--;if(failed)this.later();else this.fill();}}}
}
