import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createServer} from 'node:net';
import {RemoteHost, RemoteClient} from '../src/remoteTransport.ts';
import {createArchive, extractArchive} from '../src/safeArchive.ts';
import {AccountStore} from '../account-security/sessions.cjs';
import {publicAccount} from '../account-security/accounts.cjs';
import {randomBytes} from 'node:crypto';

test('profile archive and authenticated loopback',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'doal-io-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const src=path.join(dir,'src');
  await fs.mkdir(src);
  const data=Buffer.concat([randomBytes(1024*1024),Buffer.alloc(1024*1024)]);
  for(let i=0;i<8;i++)await fs.writeFile(path.join(src,String(i)),data);
  const timed=async fn=>{const start=performance.now();await fn();return performance.now()-start};
  const archive=[],restore=[];
  for(let n=0;n<3;n++){
    const file=path.join(dir,n+'.tgz'),out=path.join(dir,'out'+n);
    archive.push(await timed(()=>createArchive(src,file,undefined,true)));
    restore.push(await timed(()=>extractArchive(file,out)));
    for(let i=0;i<8;i++)assert((await fs.readFile(path.join(out,String(i)))).equals(data));
  }
  console.log({archive,restore});
  const db=new AccountStore(path.join(dir,'accounts.json'));
  const password=randomBytes(16).toString('hex');
  await db.bootstrap('Owner',password,true);
  const host=new RemoteHost({
    login:(name,p)=>db.loginRemote(name,p),
    current:k=>{const actor=db.current(k);return actor?publicAccount(actor):null},
    logout:k=>db.logout(k),audit:(...args)=>db.record(...args)
  },async(get,channel)=>{
    assert.equal(get()?.role,'owner');
    assert.equal(channel,'servers:get');
    return [{id:'sample'}];
  });
  const client=new RemoteClient();
  const port=await new Promise((resolve,reject)=>{
    const s=createServer();
    s.once('error',reject);
    s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))});
  });
  await host.start('127.0.0.1',port);
  let handshakes = 0;
  host.server.on('secureConnection',()=>handshakes++);
  try{
    await client.connect(host.pair('Owner').pair,'Owner',password,'Bench');
    const latencies=[];
    for(let i=0;i<50;i++)latencies.push(await timed(async()=>{
      assert.deepEqual(await client.call('servers:get',[]),[{id:'sample'}]);
    }));
    latencies.sort((a,b)=>a-b);
    console.log({handshakes,medianTLSms:latencies[24],p95TLSms:latencies[47]});
  }finally{await client.disconnect();await host.stop()}
});
