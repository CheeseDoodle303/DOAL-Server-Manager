import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {createServer} from 'node:net';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {RemoteHost, RemoteClient} from '../src/remoteTransport.ts';
import {CHUNK,RemoteTransfers,hashFile,chunkBytes} from '../src/remoteTransfers.ts';
import {AccountStore} from '../account-security/sessions.cjs';
import {publicAccount} from '../account-security/accounts.cjs';

test('bidirectional authenticated transfer benchmark',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'doal-transfer-bench-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const db=new AccountStore(path.join(dir,'accounts.json'));
  const password=randomBytes(16).toString('hex');
  await db.bootstrap('Owner',password,true);
  const transfers=new RemoteTransfers(dir);
  const host=new RemoteHost({
    login:(name,p)=>db.loginRemote(name,p),current:k=>{const a=db.current(k);return a?publicAccount(a):null},
    logout:k=>db.logout(k),audit:(...args)=>db.record(...args)
  },async(get,channel,[server,kind,id,offset,chunk],device)=>{
    assert.equal(get()?.role,'owner');
    const scope={device,server,kind};
    switch(channel){
      case 'remote:transfer-begin':
        return kind==='upload-file'?transfers.beginUpload(scope,id,offset,chunk):
          transfers.beginDownload(scope,id,file=>fs.copyFile(path.join(dir,id),file));
      case 'remote:transfer-write':return transfers.write(scope,id,offset,chunk);
      case 'remote:transfer-read':return transfers.read(scope,id,offset);
      case 'remote:transfer-finish':
        return transfers.finish(scope,id,async(file,name,valid)=>{
          assert(valid());await fs.copyFile(file,path.join(dir,name),fs.constants.COPYFILE_EXCL);return true;
        });
      default:throw Error('Unexpected operation');
    }
  },device=>transfers.revoke(device));
  const port=await new Promise((resolve,reject)=>{
    const s=createServer();s.once('error',reject);
    s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))});
  });
  await host.start('127.0.0.1',port);
  const data=randomBytes(8*CHUNK+137);
  const sha=createHash('sha256').update(data).digest('hex');
  const client=new RemoteClient();
  const report={};
  try {
    await client.connect(host.pair('Owner').pair,'Owner',password,'Transfer benchmark');
    for(const mode of ['fresh','reuse','reuse','fresh','fresh','reuse']){
      // Control uses the same pin and authorization for a new TLS connection on each call.
      if(mode==='fresh')client.agent=()=>undefined;
      else delete client.agent;
      const name=randomBytes(8).toString('hex');
      const call=(action,kind,...args)=>client.call('remote:transfer-'+action,['test',kind,...args]);
      const up='upload-file',down='download-file';
      const start=performance.now();
      const upload=await call('begin',up,name,data.length,sha);
      for(let offset=0;offset<data.length;offset+=CHUNK){
        const bytes=data.subarray(offset,offset+CHUNK);
        const ack=await call('write',up,upload.id,offset,bytes.toString('base64'));
        assert.equal(ack.offset,offset+bytes.length);
      }
      await call('finish',up,upload.id);
      const mid=performance.now();
      const download=await call('begin',down,name);
      const hash=createHash('sha256');
      for(let offset=0;offset<data.length;offset+=CHUNK){
        const result=await call('read',down,download.id,offset);
        hash.update(chunkBytes(result.data));
      }
      assert.equal(hash.digest('hex'),sha);
      await call('finish',down,download.id);
      const end=performance.now();
      assert.equal(await hashFile(path.join(dir,name)),sha);
      const rate=duration=>Number((1000*data.length/1048576/duration).toFixed(2));
      (report[mode]??=[]).push({uploadMiBs:rate(mid-start),downloadMiBs:rate(end-mid)});
    }
    console.log(report);
  } finally {await client.disconnect();await host.stop()}
});
