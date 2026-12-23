import {createServer} from 'node:tls';
import {createHash,X509Certificate} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const routeFor=secret=>createHash('sha256').update(secret,'utf8').digest('hex');
export function createRelay({key,cert,allowedRoutes,maxConnections=256}){
 const allowed=new Set(allowedRoutes);if(!allowed.size||[...allowed].some(x=>!hex(x)))throw Error('Configure at least one allowed route hash.');
 const idle=new Map(),sockets=new Set(),peers=new Map(),attempts=new Map(),idleGuards=new Map();let active=0;
 const server=createServer({key,cert,minVersion:'TLSv1.2',handshakeTimeout:10000},socket=>{
  const ip=socket.remoteAddress??'unknown';
  const now=Date.now();
  // All buckets have the same lifetime, so expiration follows insertion order.
  for(const [id,entry] of attempts){
    if(entry.until>now)break;
    attempts.delete(id);
  }
  if(!attempts.has(ip)&&attempts.size>=4096){socket.destroy();return;}
  const rate=attempts.get(ip)??{count:0,until:now+60000};
  rate.count++;
  attempts.set(ip,rate);
  if(sockets.size>=maxConnections||rate.count>600){socket.destroy();return;}
  sockets.add(socket);socket.on('error',()=>socket.destroy());socket.on('close',()=>{sockets.delete(socket);idleGuards.delete(socket);const peer=peers.get(socket);if(peer){peers.delete(socket);peers.delete(peer);active--;peer.destroy();}for(const [route,list] of idle){list.delete(socket);if(!list.size)idle.delete(route);}});
  let buf=Buffer.alloc(0);socket.setTimeout(10000,()=>socket.destroy());
  const parse=chunk=>{buf=Buffer.concat([buf,chunk]);const n=buf.indexOf(10);if(n<0&&buf.length>160||n>160){socket.destroy();return;}if(n<0)return;socket.pause();socket.off('data',parse);const [role,id,...extra]=buf.subarray(0,n).toString('ascii').split(' ');if(extra.length||!hex(id)||buf.length!==n+1){socket.destroy();return;}
   if(role==='HOST'){const route=routeFor(id);if(!allowed.has(route)){socket.end('DENIED\n');return;}const list=idle.get(route)??new Set();if(list.size>=8){socket.end('BUSY\n');return;}list.add(socket);idle.set(route,list);socket.setTimeout(45000+Math.floor(Math.random()*45000),()=>socket.destroy());const guard=()=>socket.destroy();idleGuards.set(socket,guard);socket.on('data',guard);socket.resume();socket.write('READY\n');return;}
   if(role!=='CLIENT'||!allowed.has(id)){socket.end('DENIED\n');return;}const list=idle.get(id);const host=list&&[...list].find(x=>!x.destroyed);if(!host||active>=Math.floor(maxConnections/2)){socket.end('OFFLINE\n');return;}list.delete(host);if(!list.size)idle.delete(id);const guard=idleGuards.get(host);if(guard)host.off('data',guard);idleGuards.delete(host);host.pause();active++;peers.set(socket,host);peers.set(host,socket);socket.setTimeout(240000,()=>socket.destroy());host.setTimeout(240000,()=>host.destroy());host.write('GO\n');socket.write('GO\n');host.pipe(socket);socket.pipe(host);
  };socket.on('data',parse);
 });server.maxConnections=maxConnections;server.on('tlsClientError',()=>{});
 return {server,state:()=>({active,waiting:[...idle.values()].reduce((n,x)=>n+x.size,0)}),close:()=>{for(const socket of sockets)socket.destroy();return new Promise(resolve=>server.close(resolve));}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const port=Number(process.env.DOAL_RELAY_PORT??443);const allowedRoutes=(process.env.DOAL_RELAY_ROUTES??'').split(',').map(x=>x.trim()).filter(Boolean);
 if(!process.env.DOAL_RELAY_KEY||!process.env.DOAL_RELAY_CERT||!Number.isInteger(port)||port<1||port>65535)throw Error('Set DOAL_RELAY_KEY, DOAL_RELAY_CERT, DOAL_RELAY_ROUTES and optionally DOAL_RELAY_PORT.');
 const cert=readFileSync(process.env.DOAL_RELAY_CERT);
 const leaf=new X509Certificate(cert);
 if(Date.now()<Date.parse(leaf.validFrom)||Date.now()>=Date.parse(leaf.validTo))throw Error('The relay certificate is outside its validity period.');
 const hostname=process.env.DOAL_RELAY_HOST;
 if(hostname&&!leaf.checkHost(hostname))throw Error('Certificate does not cover the relay hostname.');
 const relay=createRelay({key:readFileSync(process.env.DOAL_RELAY_KEY),cert,allowedRoutes});
 if(process.argv.includes('--check')){
   if(!hostname)throw Error('Set DOAL_RELAY_HOST to the public DNS hostname to check.');
   console.log('Relay key, certificate, hostname, port and route configuration validated. Certificate expiry '+leaf.validTo);
 }else{
   relay.server.listen(port,'0.0.0.0',()=>console.log('DOAL relay listening on '+port));
   for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>void relay.close().then(()=>process.exit(0)));
 }
}
