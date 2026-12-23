import { Agent as HttpsAgent, createServer, request, type Server } from 'node:https';
import { Agent as HttpAgent, request as httpRequest } from 'node:http';
import { connect as tlsConnect } from 'node:tls';
import { connectRelay, RelayPool, publicRelay, relayEndpoint, relayRegistration, type RelayEndpoint, type RelayRegistration, type RelayTrust } from './remoteRelay.ts';
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { createHash, createPrivateKey, randomBytes, randomUUID, timingSafeEqual, X509Certificate } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { checkServerIdentity } from 'node:tls';
import { hostIdentity } from './remoteTls.ts';
import { privateAddress, remotePort, remoteCall } from './remotePolicy.ts';
import type { RemoteAccount, HostState, ClientState, RemoteDevice } from './remoteTypes.ts';
const LIMIT=12*1024*1024, SESSION=12*3600000, REMEMBER=180*86400000, PAIR=5*60000;
const secret=()=>randomBytes(32).toString('hex');
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const token=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const equal=(a:string,b:string)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const text=(v:unknown,n:number):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[\x00-\x1f\x7f]/.test(v);
export function hostAddresses(){return [...new Set(['127.0.0.1',...Object.values(networkInterfaces()).flatMap(list=>list??[]).filter(x=>x.family==='IPv4'&&privateAddress(x.address)).map(x=>x.address)])];}
type Endpoint={address:string;port:number;cert:string;relay?:RelayEndpoint};
type Pair=Endpoint&{code:string};
function validEndpoint(p:unknown):p is Endpoint{if(!p||typeof p!=='object')return false;const e=p as Endpoint;try{return privateAddress(e.address)&&remotePort(e.port)&&typeof e.cert==='string'&&e.cert.length<=8000&&new X509Certificate(e.cert).subject==='CN=doal-host'&&Date.parse(new X509Certificate(e.cert).validTo)>Date.now()&&(!e.relay||relayEndpoint(e.relay));}catch{return false;}}
export function parsePair(raw:unknown):Pair{
 if(typeof raw!=='string'||raw.length>16000||!/^DOAL11\.[A-Za-z0-9_-]+$/.test(raw))throw Error('Invalid pairing bundle.');
 const p=JSON.parse(Buffer.from(raw.slice(7),'base64url').toString('utf8')) as Pair;
 if(!validEndpoint(p)||!token(p.code))throw Error('Invalid pairing bundle.');
 const cert=new X509Certificate(p.cert);if(cert.subject!=='CN=doal-host'||Date.parse(cert.validTo)<=Date.now())throw Error('Invalid or expired host certificate.');return {address:p.address,port:p.port,cert:p.cert,code:p.code,...(p.relay?{relay:{host:p.relay.host,port:p.relay.port,route:p.relay.route}}:{})};
}
async function body(req:IncomingMessage){const chunks:Buffer[]=[];let bytes=0;for await(const chunk of req){const b=Buffer.from(chunk);bytes+=b.length;if(bytes>LIMIT)throw Error('Request exceeds size limit.');chunks.push(b);}const value:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid request.');return value as Record<string,unknown>;}
function reply(res:ServerResponse,status:number,value:unknown){if(res.destroyed)return;let data=JSON.stringify(value);if(Buffer.byteLength(data)>LIMIT){status=413;data=JSON.stringify({error:'Response exceeds size limit.'});}res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','Content-Length':Buffer.byteLength(data),'X-Content-Type-Options':'nosniff'});res.end(data);}
export type RemoteAuth={login:(name:string,password:string,remember?:boolean)=>Promise<{token:string;account:RemoteAccount}>;current:(token:string)=>RemoteAccount|null;logout:(token:string)=>Promise<unknown>;audit:(actor:RemoteAccount,action:string,target:string,serverId?:string)=>Promise<unknown>};
export type RemoteInvoke=(current:()=>RemoteAccount|null,channel:string,args:unknown[],device:string)=>Promise<unknown>;
type Device=RemoteDevice&{authToken:string;key:string;busy:boolean};
export type SavedHost={identity:ReturnType<typeof hostIdentity>;devices:Omit<Device,'busy'>[]};
export type SavedClient={endpoint:Endpoint;bearer:string;account:RemoteAccount};
type Save<T>=(snapshot:T|null)=>Promise<void>;

export class RemoteHost{
 private server?:Server;private identity?:ReturnType<typeof hostIdentity>;private address?:string;private port?:number;private pairing?:{hash:string;name:string;expires:number};private devices=new Map<string,Device>();private active=0;private pairingBusy=false;private attempts=0;private attemptsUntil=0;private generation=0;private timer?:ReturnType<typeof setInterval>;
 private auth:RemoteAuth;private invoke:RemoteInvoke;private cleanup:(device:string)=>Promise<unknown>;
 private pool?:RelayPool;private registration?:RelayRegistration;private saveQueue=Promise.resolve();
 private save?:Save<SavedHost>;private trust?:RelayTrust;
 constructor(auth:RemoteAuth,invoke:RemoteInvoke,cleanup:(device:string)=>Promise<unknown>=async()=>{},save?:Save<SavedHost>,trust?:RelayTrust){this.auth=auth;this.invoke=invoke;this.cleanup=cleanup;this.save=save;this.trust=trust;}
 restore(saved:SavedHost|null){if(this.server)throw Error('Stop host before restoring identity.');if(!saved)return;const cert=new X509Certificate(saved.identity.cert);if(cert.subject!=='CN=doal-host'||cert.fingerprint256!==saved.identity.fingerprint||!cert.checkPrivateKey(createPrivateKey(saved.identity.key)))throw Error('Saved host identity is invalid.');this.identity=saved.identity;this.devices.clear();for(const d of saved.devices){if(token(d.key)&&token(d.authToken)&&d.expiresAt>Date.now()&&this.auth.current(d.authToken)&&text(d.id,80)&&text(d.name,80)&&text(d.account,80))this.devices.set(d.key,{...d,busy:false});if(this.devices.size>=32)break;}}
 private persist(){if(!this.save)return Promise.resolve();const value=this.identity?{identity:this.identity,devices:[...this.devices.values()].map(({busy,...d})=>d)}:null;const job=this.saveQueue.then(()=>this.save!(value));this.saveQueue=job.catch(()=>{});return job;}
 configureRelay(registration?:RelayRegistration){if(registration&&!relayRegistration(registration))throw Error('Invalid relay registration.');this.pool?.stop();this.pool=undefined;this.registration=registration;if(registration&&this.server?.listening&&this.address&&this.port){this.pool=new RelayPool(registration,{address:this.address,port:this.port},this.trust);this.pool.start();}return this.state();}
 // Application exit keeps enrolled devices; explicit Stop retains Release 11 revocation semantics.
 suspend(){this.generation++;this.pairing=undefined;this.pool?.stop();this.pool=undefined;const server=this.server;this.server=undefined;if(this.timer)clearInterval(this.timer);this.timer=undefined;server?.close();server?.closeAllConnections();for(const d of this.devices.values())d.busy=false;}

 state():HostState{return {running:!!this.server?.listening,addresses:hostAddresses(),address:this.address,port:this.port,fingerprint:this.identity?.fingerprint,devices:[...this.devices.values()].map(({id,name,account,createdAt,lastSeen,expiresAt})=>({id,name,account,createdAt,lastSeen,expiresAt})),pairExpires:this.pairing?.expires,relay:this.registration?publicRelay(this.registration):undefined,relayStatus:this.pool?.state(),remembered:!!this.save};}
 async start(address:unknown,port:unknown){
  if(this.server)throw Error('Stop the existing host first.');if(!privateAddress(address)||!hostAddresses().includes(address)||!remotePort(port))throw Error('Choose a local private network interface and a valid port.');
  if(this.save&&this.identity&&Date.parse(new X509Certificate(this.identity.cert).validTo)<=Date.now()+60000){for(const d of [...this.devices.values()])await this.revoke(d.id);this.identity=undefined;}const identity=this.save?(this.identity??hostIdentity(365)):hostIdentity();const server=createServer({key:identity.key,cert:identity.cert,minVersion:'TLSv1.2',requestTimeout:30000,headersTimeout:10000,maxHeaderSize:8192},(req,res)=>{void this.handle(req,res);});
  this.server=server;server.maxConnections=32;server.keepAliveTimeout=5000;server.setTimeout(120000);server.on('error',()=>{});
  try{await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(port,address,()=>{server.removeListener('error',reject);resolve();});});if(this.server!==server)throw Error('Host stopped.');this.identity=identity;this.address=address;this.port=port;this.generation++;this.timer=setInterval(()=>{void this.sweep();},30000);this.timer.unref();await this.persist();this.configureRelay(this.registration);return this.state();}catch(e){if(this.server===server)this.suspend();server.close();throw e;}
 }
 pair(name:unknown){if(!this.server?.listening||!this.identity||!this.address||!this.port)throw Error('Start the host first.');if(!text(name,80))throw Error('Enter the exact DOAL account username.');const code=secret();this.pairing={hash:digest(code),name:name.trim().toLowerCase(),expires:Date.now()+PAIR};const bundle='DOAL11.'+Buffer.from(JSON.stringify({address:this.address,port:this.port,cert:this.identity.cert,code,...(this.registration?{relay:publicRelay(this.registration)}:{})})).toString('base64url');return {...this.state(),pair:bundle};}
 async revoke(id:unknown){const found=[...this.devices.values()].find(d=>d.id===id);if(found){this.devices.delete(found.key);const actor=this.auth.current(found.authToken);await this.auth.logout(found.authToken);await this.persist();await this.cleanup(found.id);if(actor)await this.auth.audit(actor,'Remote device revoked',found.name);}return this.state();}
 async sweep(){if(this.identity&&Date.parse(new X509Certificate(this.identity.cert).validTo)<=Date.now()+30000){await this.stop();return;}for(const d of [...this.devices.values()])if(d.expiresAt<=Date.now()||!this.auth.current(d.authToken))await this.revoke(d.id).catch(()=>{});}
 async stop(){this.suspend();if(!this.save)this.identity=undefined;this.address=undefined;this.port=undefined;const devices=[...this.devices.values()];this.devices.clear();await Promise.allSettled(devices.flatMap(d=>[this.auth.logout(d.authToken),this.cleanup(d.id)]));await this.persist();return this.state();}
 private current(d:Device){return this.server?.listening&&this.devices.get(d.key)===d&&d.expiresAt>Date.now()?this.auth.current(d.authToken):null;}
 private async handle(req:IncomingMessage,res:ServerResponse){
  if(this.active>=16){reply(res,429,{error:'Host busy.'});return;}this.active++;
  try{
   if(!this.server?.listening||req.method!=='POST'||req.url!=='/doal/v1'||req.headers.origin||req.headers['content-type']!=='application/json'){reply(res,404,{error:'Unsupported request.'});return;}
   const data=await body(req);if(data.action==='pair'){
    if(this.attemptsUntil<Date.now()){this.attempts=0;this.attemptsUntil=Date.now()+60000;}if(this.attempts>=8||this.pairingBusy||this.devices.size>=32){reply(res,429,{error:'Pairing unavailable. Try again later.'});return;}this.attempts++;
    const p=this.pairing;if(!p||p.expires<=Date.now()||!token(data.code)||!equal(p.hash,digest(data.code))||!text(data.name,80)||data.name.trim().toLowerCase()!==p.name||!text(data.device,80)||typeof data.password!=='string'||data.password.length>256){reply(res,401,{error:'Invalid pairing or credentials.'});return;}
    this.pairingBusy=true;const generation=this.generation;
    try{const auth=await this.auth.login(data.name,data.password,!!this.save);if(generation!==this.generation||this.pairing!==p||!this.server?.listening){await this.auth.logout(auth.token);throw Error('Pairing cancelled.');}this.pairing=undefined;const bearer=secret(),key=digest(bearer),now=Date.now();const d:Device={key,authToken:auth.token,id:randomUUID(),name:data.device,account:auth.account.name,createdAt:now,lastSeen:now,expiresAt:now+(this.save?REMEMBER:SESSION),busy:false};try{await this.auth.audit(auth.account,'Remote device enrolled',d.name);}catch(e){await this.auth.logout(auth.token);throw e;}if(generation!==this.generation){await this.auth.logout(auth.token);throw Error('Host stopped.');}this.devices.set(key,d);try{await this.persist();if(generation!==this.generation||!this.current(d))throw Error('Pairing cancelled.');}catch(e){this.devices.delete(key);await this.auth.logout(auth.token);await this.persist().catch(()=>{});throw e;}reply(res,200,{value:{bearer,account:auth.account}});}catch{reply(res,401,{error:'Invalid pairing or credentials.'});}finally{this.pairingBusy=false;}return;
   }
   const header=req.headers.authorization;const bearer=typeof header==='string'&&header.startsWith('Bearer ')?header.slice(7):undefined;
   const d=token(bearer)?this.devices.get(digest(bearer)):undefined;const actor=d&&this.current(d);if(!d||!actor){reply(res,401,{error:'Remote session expired or revoked. Pair again.'});return;}
   d.lastSeen=Date.now();if(data.action==='status'){reply(res,200,{value:actor});return;}
   if(data.action==='logout'){await this.revoke(d.id);reply(res,200,{value:true});return;}
   if(data.action!=='call')throw Error('Unsupported remote action.');remoteCall(data.channel,data.args);const channel=data.channel as string;
   if(d.busy){reply(res,429,{error:'Another operation is in progress on this device.'});return;}d.busy=true;
   const generation=this.generation;try{const value=await this.invoke(()=>generation===this.generation?this.current(d):null,channel,data.args,d.id);if(generation!==this.generation||!this.current(d)){reply(res,401,{error:'Remote session revoked.'});return;}reply(res,200,{value});}finally{d.busy=false;}
  }catch(e){reply(res,400,{error:e instanceof Error?e.message.slice(0,300):'Remote request failed.'});}finally{this.active--;}
 }
}
function hostTls(p:Endpoint) {
 const pin = new X509Certificate(p.cert).fingerprint256;
 const verify:typeof checkServerIdentity = (name,cert) => checkServerIdentity(name,cert) ??
   (cert.fingerprint256 === pin ? undefined : Error('Host certificate changed.'));
 return {servername:'doal-host',ca:p.cert,rejectUnauthorized:true,checkServerIdentity:verify,minVersion:'TLSv1.2' as const};
}
async function send(p:Endpoint,data:unknown,bearer?:string,trust?:RelayTrust,direct?:HttpsAgent):Promise<unknown>{
 const payload=JSON.stringify(data);if(Buffer.byteLength(payload)>LIMIT)throw Error('Request exceeds size limit.');
 const tlsOptions=direct && !p.relay ? {} : hostTls(p);
 let agent:HttpAgent|undefined;let tunnel:Awaited<ReturnType<typeof connectRelay>>|undefined;let inner:ReturnType<typeof tlsConnect>|undefined;
 try{
  if(p.relay){tunnel=await connectRelay(p.relay,trust);inner=tlsConnect({socket:tunnel,...tlsOptions});inner.on('error',()=>{});await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>inner!.destroy(Error('Host TLS handshake timed out.')),10000);timer.unref();inner!.once('secureConnect',()=>{clearTimeout(timer);resolve();});inner!.once('error',e=>{clearTimeout(timer);reject(e);});inner!.once('close',()=>{clearTimeout(timer);reject(Error('Host closed connection.'));});});agent=new HttpAgent({keepAlive:false});agent.createConnection=()=>inner!;}
  return await new Promise((resolve,reject)=>{const headers={'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload),...(bearer?{Authorization:'Bearer '+bearer}:{})};const onResponse=(res:IncomingMessage)=>{let size=0;const chunks:Buffer[]=[];res.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>LIMIT){req.destroy(Error('Response exceeds size limit.'));return;}chunks.push(chunk);});res.on('error',reject);res.on('end',()=>{try{const result=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(res.statusCode!==200)throw Object.assign(Error(result.error??'Remote request failed.'),{status:res.statusCode});resolve(result.value);}catch(e){reject(e);}});};
   const req=agent?httpRequest({hostname:'doal-host',port:p.port,path:'/doal/v1',method:'POST',agent,headers},onResponse):request({hostname:p.address,port:p.port,path:'/doal/v1',method:'POST',agent:direct??false,headers,...tlsOptions},onResponse);
   const deadline=setTimeout(()=>req.destroy(Error('Remote request timed out. Check the host before repeating a change.')),typeof data==='object'&&data&&'action' in data&&['status','logout','pair'].includes(String(data.action))?15000:180000);deadline.unref();req.on('close',()=>clearTimeout(deadline));req.setTimeout(120000,()=>req.destroy(Error('Remote request timed out. Check the host before repeating a change.')));req.on('error',reject);req.end(payload);
  });
 }finally{agent?.destroy();inner?.destroy();tunnel?.destroy();}
}
export class RemoteClient{
 // Keep direct sockets scoped to one client. Recheck the session on every request.
 private direct?: HttpsAgent;
 private agent(endpoint: Endpoint) {
   if (endpoint.relay) return undefined;
   return this.direct ??= new HttpsAgent({...hostTls(endpoint),keepAlive:true,maxFreeSockets:1,maxSockets:4,maxCachedSessions:0});
 }
 private closeAgent(){this.direct?.destroy();this.direct=undefined;}
 private endpoint?:Endpoint;private bearer?:string;private account?:RemoteAccount;private connected=false;private connecting=false;private generation=0;
 private save?:Save<SavedClient>;private trust?:RelayTrust;private saveQueue=Promise.resolve();
 constructor(save?:Save<SavedClient>,trust?:RelayTrust){this.save=save;this.trust=trust;}
 restore(saved:SavedClient|null){if(!saved)return;if(!validEndpoint(saved.endpoint)||!token(saved.bearer)||!saved.account||typeof saved.account.id!=='string'||!text(saved.account.name,80))throw Error('Saved remote sign-in is invalid or expired.');this.closeAgent();this.endpoint=saved.endpoint;this.bearer=saved.bearer;this.account=saved.account;this.connected=false;}
 private persist(){if(!this.save)return Promise.resolve();const value=this.endpoint&&this.bearer&&this.account?{endpoint:this.endpoint,bearer:this.bearer,account:this.account}:null;const job=this.saveQueue.then(()=>this.save!(value));this.saveQueue=job.catch(()=>{});return job;}
 state():ClientState{return {connected:this.connected,address:this.endpoint?.address,port:this.endpoint?.port,account:this.account,fingerprint:this.endpoint?new X509Certificate(this.endpoint.cert).fingerprint256:undefined,relay:this.endpoint?.relay,remembered:!!this.endpoint&&!!this.save};}
 async connect(raw:unknown,name:unknown,password:unknown,device:unknown){if(this.endpoint||this.connecting)throw Error('Disconnect before pairing a new host.');const pair=parsePair(raw);if(!text(name,80)||typeof password!=='string'||password.length>256||!text(device,80))throw Error('Invalid sign-in details.');this.connecting=true;const generation=++this.generation;try{const result=await send(pair,{action:'pair',code:pair.code,name,password,device},undefined,this.trust) as {bearer:string;account:RemoteAccount};if(!token(result?.bearer)||!result.account)throw Error('Invalid host response.');if(generation!==this.generation){await send(pair,{action:'logout'},result.bearer,this.trust).catch(()=>{});throw Error('Connection cancelled.');}this.endpoint={address:pair.address,port:pair.port,cert:pair.cert,...(pair.relay?{relay:pair.relay}:{})};this.bearer=result.bearer;this.account=result.account;this.connected=true;try{await this.persist();}catch(e){await this.disconnect().catch(()=>{});throw e;}return this.state();}finally{this.connecting=false;}}
 async call(channel:string,args:unknown[]){remoteCall(channel,args);return this.send({action:'call',channel,args});}
 async refresh(){this.account=await this.send({action:'status'}) as RemoteAccount;return this.state();}
 private async send(data:unknown){if(!this.endpoint||!this.bearer)throw Error('Pair a remote host first.');const generation=this.generation;try{const result=await send(this.endpoint,data,this.bearer,this.trust,this.agent(this.endpoint));if(generation!==this.generation)throw Error('Connection changed.');this.connected=true;return result;}catch(e){if(generation===this.generation){const status=(e as {status?:number}).status;if(!status||status===401)this.connected=false;if(status===401){this.closeAgent();this.generation++;this.endpoint=undefined;this.bearer=undefined;this.account=undefined;await this.persist();}}throw e;}}
 async disconnect(){this.generation++;this.closeAgent();const endpoint=this.endpoint,bearer=this.bearer;this.endpoint=undefined;this.bearer=undefined;this.account=undefined;this.connected=false;await this.persist();if(endpoint&&bearer)await send(endpoint,{action:'logout'},bearer,this.trust).catch(()=>{});return this.state();}
}
