import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createServer} from 'node:net';
import {setTimeout as wait} from 'node:timers/promises';
import {RemoteHost,RemoteClient,parsePair} from '../src/remoteTransport.ts';
import {hostIdentity} from '../src/remoteTls.ts';
import {createRegistration,relayRegistration,relayEndpoint,connectRelay,publicRelay} from '../src/remoteRelay.ts';
import {createRelay} from '../relay-service/server.mjs';
import {AccountStore} from '../account-security/sessions.cjs';
import {publicAccount} from '../account-security/accounts.cjs';
import {authorizeDesktop,serverPermission} from '../src/desktopAuthorization.ts';
import {policyChannel} from '../src/remotePolicy.ts';
const password='test-only-password-123';
const port=()=>new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});});
const waitFor=async(fn)=>{for(let n=0;n<100;n++){if(fn())return;await wait(100);}throw Error('Timed out waiting for relay');};
test('relay reuses a pinned host connection, coalesces status refresh and releases its tunnel', async t=>{
 const f=await fixture(t), identity=hostIdentity(), relayPort=await port();
 const registration=createRegistration('127.0.0.1',relayPort);
 const trust={ca:identity.cert,servername:'doal-host'};
 const service=createRelay({key:identity.key,cert:identity.cert,allowedRoutes:[registration.route]});
 await new Promise((resolve,reject)=>{
  service.server.once('error',reject);
  service.server.listen(relayPort,'127.0.0.1',resolve);
 });
 t.after(()=>service.close());
 const host=f.createHost(trust);
 host.configureRelay(registration);
 await host.start('127.0.0.1',await port());
 await waitFor(()=>host.state().relayStatus?.ready);
 let handshakes=0;
 host.server.on('secureConnection',()=>handshakes++);
 const client=f.createClient(trust);
 await client.connect(host.pair('Viewer').pair,'Viewer',password,'Test laptop');
 assert.equal(handshakes,1);
 const refresh=client.refresh();
 assert.strictEqual(client.refresh(),refresh);
 await refresh;
 for(let i=0;i<20;i++){
  assert.deepEqual(await client.call('servers:get',[]),[{id:'s'}]);
 }
 assert.equal(handshakes,2);
 if(process.env.DOAL_PROFILE_RELAY==='1'){
  const before={times:[],connections:0}, after={times:[],connections:0};
  let last=handshakes;
  for(let i=0;i<30;i++){
   for(const reuse of i%2?[false,true]:[true,false]){
    client.closeAgent();
    const sample=reuse?after:before;
    for(let j=0;j<2;j++){
     if(!reuse)client.closeAgent();
     const start=performance.now();
     assert.deepEqual(await client.call('servers:get',[]),[{id:'s'}]);
     sample.times.push(performance.now()-start);
    }
    sample.connections+=handshakes-last;
    last=handshakes;
   }
  }
  const summarize=sample=>{
   const times=sample.times.sort((a,b)=>a-b);
   return {
    requests:times.length,
    connections:sample.connections,
    p50:times[Math.floor(times.length*.5)].toFixed(3),
    p95:times[Math.ceil(times.length*.95)-1].toFixed(3),
   };
  };
  t.diagnostic(JSON.stringify({units:'ms',fresh:summarize(before),reused:summarize(after)}));
 }
 await waitFor(()=>service.state().active===1);
 const beforeConfigure=handshakes;
 host.configureRelay({...registration});
 assert.deepEqual(await client.call('servers:get',[]),[{id:'s'}]);
 assert.equal(handshakes,beforeConfigure);
 await client.disconnect();
 await waitFor(()=>service.state().active===0);
 assert.deepEqual(host.state().devices,[]);
});
test('saved client reconnects after an offline launch without opening the remote panel',async t=>{
 const f=await fixture(t),p=await port(),host=f.createHost();
 await host.start('127.0.0.1',p);
 const first=f.createClient();
 await first.connect(host.pair('Viewer').pair,'Viewer',password,'Laptop');
 first.suspend();
 host.suspend();

 const restored=f.createClient();
 t.after(()=>restored.suspend());
 restored.startReconnect();
 await wait(250);
 assert.equal(restored.state().connected,false);
 assert.equal(restored.state().remembered,true);
 const calls=f.invocations();
 await host.start('127.0.0.1',p);
 await waitFor(()=>restored.state().connected);
 assert.equal(f.invocations(),calls);
 assert.deepEqual(await restored.call('servers:start',['s']),{ok:true});
 await assert.rejects(restored.call('servers:start',['private']),/Permission denied/);
 restored.suspend();
 assert.equal(restored.state().connected,false);
 assert(f.savedClient());
});
async function fixture(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'doal-auto-'));const db=path.join(dir,'accounts.json');let store=new AccountStore(db);const owner=await store.bootstrap('Owner',password,true);const viewer=await store.add(owner.token,'Viewer',password,'viewer',['s'],{s:['view','start','players']});let savedHost=null,savedClient=null,invocations=0;const auth={login:(n,p,r)=>store.loginRemote(n,p,r),current:k=>{const a=store.current(k);return a?publicAccount(a):null;},logout:k=>store.logout(k),audit:(a,b,c,d)=>store.record(a,b,c,d)};const invoke=async(get,c,args)=>{const a=get();if(!a||!authorizeDesktop(a,policyChannel(c,args),args))throw Error('Permission denied');invocations++;return c==='servers:get'?[{id:'s'},{id:'private'}].filter(s=>serverPermission(a,'view',s.id)):{ok:true};};const hosts=[];const createHost=trust=>{const h=new RemoteHost(auth,invoke,async()=>{},async x=>{savedHost=structuredClone(x);},trust);h.restore(savedHost);hosts.push(h);return h;};const createClient=trust=>{const c=new RemoteClient(async x=>{savedClient=structuredClone(x);},trust);c.restore(savedClient);return c;};t.after(async()=>{for(const h of hosts)h.suspend();await fs.rm(dir,{recursive:true,force:true});});return {owner,viewer,createHost,createClient,get store(){return store;},reload:async()=>{store=new AccountStore(db);await store.read();},savedHost:()=>savedHost,savedClient:()=>savedClient,invocations:()=>invocations};}
test('remembered certificate and session survive restart',async t=>{const f=await fixture(t),p=await port();let h=f.createHost(),c=f.createClient();await h.start('127.0.0.1',p);const before=h.state().fingerprint;await c.connect(h.pair('Viewer').pair,'Viewer',password,'Laptop');assert.equal(c.state().remembered,true);assert.equal(f.savedHost().devices.length,1);assert(!JSON.stringify(f.savedClient()).includes(password));assert(f.savedHost().devices[0].expiresAt>Date.now()+179*86400000);assert.deepEqual(await c.call('servers:get',[]),[{id:'s'}]);h.suspend();await f.reload();h=f.createHost();c=f.createClient();await h.start('127.0.0.1',p);assert.equal(h.state().fingerprint,before);assert.equal((await c.refresh()).connected,true);assert.deepEqual(await c.call('servers:start',['s']),{ok:true});await assert.rejects(c.call('servers:start',['private']),/Permission denied/);await h.revoke(h.state().devices[0].id);await assert.rejects(c.refresh(),/expired|revoked/);assert.equal(f.savedClient(),null);assert.equal(f.savedHost().devices.length,0);});
test('explicit stop revokes remembered credentials across restart',async t=>{const f=await fixture(t),p=await port();let h=f.createHost();const c=f.createClient();await h.start('127.0.0.1',p);await c.connect(h.pair('Viewer').pair,'Viewer',password,'Laptop');await h.stop();assert.equal(f.savedHost().devices.length,0);await f.reload();h=f.createHost();await h.start('127.0.0.1',p);await assert.rejects(c.refresh(),/revoked|expired/);assert.equal(f.savedClient(),null);});
test('disabled account invalidates remembered sessions',async t=>{const f=await fixture(t),p=await port();const h=f.createHost(),c=f.createClient();await h.start('127.0.0.1',p);await c.connect(h.pair('Viewer').pair,'Viewer',password,'Laptop');await f.store.edit(f.owner.token,f.viewer.account.id,{name:'Viewer',role:'viewer',serverIds:['s'],permissions:{s:['view','start']},disabled:true});h.suspend();await f.reload();const next=f.createHost();await next.start('127.0.0.1',p);assert.equal(next.state().devices.length,0);await assert.rejects(c.refresh(),/revoked|expired/);});
test('offline client retains authorization without replaying writes',async t=>{const f=await fixture(t),p=await port();const h=f.createHost(),c=f.createClient();await h.start('127.0.0.1',p);await c.connect(h.pair('Viewer').pair,'Viewer',password,'Laptop');h.suspend();const count=f.invocations();await assert.rejects(c.call('servers:start',['s']));assert(f.savedClient());assert.equal(c.state().connected,false);await h.start('127.0.0.1',p);await c.refresh();assert.equal(f.invocations(),count);});
test('relay registration validates route and never shares registration secret',()=>{const r=createRegistration('relay.example.org',443);assert(relayRegistration(r));assert(relayEndpoint(publicRelay(r)));assert.equal('secret' in publicRelay(r),false);assert.equal(relayRegistration({...r,route:'0'.repeat(64)}),false);assert.throws(()=>createRegistration('https://example.org/path',443));assert.throws(()=>createRegistration('relay.example.org',0));});
test('nested TLS relay pairing, host address change, restart and permissions',async t=>{const f=await fixture(t),id=hostIdentity(),rp=await port(),hp=await port();const reg=createRegistration('127.0.0.1',rp),trust={ca:id.cert,servername:'doal-host'};const service=createRelay({key:id.key,cert:id.cert,allowedRoutes:[reg.route]});await new Promise((res,rej)=>{service.server.once('error',rej);service.server.listen(rp,'127.0.0.1',res);});t.after(()=>service.close());let h=f.createHost(trust),c=f.createClient(trust);h.configureRelay(reg);await h.start('127.0.0.1',hp);await waitFor(()=>h.state().relayStatus?.ready);const bundle=h.pair('Viewer').pair;assert.equal(parsePair(bundle).relay.route,reg.route);assert(!bundle.includes(reg.secret));await c.connect(bundle,'Viewer',password,'Remote laptop');assert.deepEqual(await c.call('servers:get',[]),[{id:'s'}]);await assert.rejects(c.call('servers:start',['private']),/Permission denied/);h.suspend();await f.reload();h=f.createHost(trust);h.configureRelay(reg);c=f.createClient(trust);await h.start('127.0.0.1',await port());await waitFor(()=>h.state().relayStatus?.ready);await wait(300);assert.equal((await c.refresh()).connected,true);assert.deepEqual(await c.call('servers:start',['s']),{ok:true});await h.revoke(h.state().devices[0].id);await assert.rejects(c.refresh(),/revoked|expired/);});
test('relay rejects unknown routes and wrong pinned host certificate',async t=>{const f=await fixture(t),id=hostIdentity(),p=await port(),r=createRegistration('127.0.0.1',p),trust={ca:id.cert,servername:'doal-host'};const service=createRelay({key:id.key,cert:id.cert,allowedRoutes:[r.route]});await new Promise(resolve=>service.server.listen(p,'127.0.0.1',resolve));t.after(()=>service.close());await assert.rejects(connectRelay(publicRelay(r),trust),/offline/);await assert.rejects(connectRelay({...publicRelay(r),route:'0'.repeat(64)},trust),/rejected/);const h=f.createHost(trust);h.configureRelay(r);await h.start('127.0.0.1',await port());await waitFor(()=>h.state().relayStatus?.ready);const pair=parsePair(h.pair('Viewer').pair);const wrong='DOAL11.'+Buffer.from(JSON.stringify({...pair,cert:hostIdentity().cert})).toString('base64url');await assert.rejects(f.createClient(trust).connect(wrong,'Viewer',password,'Untrusted pin'),/certificate|self.signed|unable to verify/i);assert.equal(h.state().devices.length,0);});
test('two enrolled clients operate independently through the same relay; revocation is device-scoped',async t=>{const f=await fixture(t),id=hostIdentity(),rp=await port(),trust={ca:id.cert,servername:'doal-host'},reg=createRegistration('127.0.0.1',rp);const service=createRelay({key:id.key,cert:id.cert,allowedRoutes:[reg.route]});await new Promise(resolve=>service.server.listen(rp,'127.0.0.1',resolve));t.after(()=>service.close());const h=f.createHost(trust);h.configureRelay(reg);await h.start('127.0.0.1',await port());await waitFor(()=>h.state().relayStatus?.ready);const a=new RemoteClient(undefined,trust),b=new RemoteClient(undefined,trust);await a.connect(h.pair('Viewer').pair,'Viewer',password,'First laptop');await b.connect(h.pair('Viewer').pair,'Viewer',password,'Second laptop');const results=await Promise.all([a.call('servers:get',[]),b.call('servers:get',[])]);assert.deepEqual(results,[[{id:'s'}],[{id:'s'}]]);await h.revoke(h.state().devices.find(d=>d.name==='First laptop').id);await assert.rejects(a.refresh(),/revoked|expired/);assert.equal((await b.refresh()).connected,true);await b.disconnect();});
test('relay restart is recovered automatically without pairing or mutation replay',async t=>{const f=await fixture(t),id=hostIdentity(),rp=await port(),trust={ca:id.cert,servername:'doal-host'},reg=createRegistration('127.0.0.1',rp);const makeRelay=()=>createRelay({key:id.key,cert:id.cert,allowedRoutes:[reg.route]});let service=makeRelay();await new Promise(resolve=>service.server.listen(rp,'127.0.0.1',resolve));t.after(()=>service.close());const h=f.createHost(trust),c=f.createClient(trust);h.configureRelay(reg);await h.start('127.0.0.1',await port());await waitFor(()=>h.state().relayStatus?.ready);await c.connect(h.pair('Viewer').pair,'Viewer',password,'Laptop');await service.close();await waitFor(()=>!h.state().relayStatus?.ready);const count=f.invocations();await assert.rejects(c.call('servers:start',['s']));assert(f.savedClient());service=makeRelay();await new Promise(resolve=>service.server.listen(rp,'127.0.0.1',resolve));await waitFor(()=>h.state().relayStatus?.ready);assert.equal((await c.refresh()).connected,true);assert.equal(f.invocations(),count);});
