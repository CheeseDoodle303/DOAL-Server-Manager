import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {hostIdentity} from '../src/remoteTls.ts';

test('relay preflight checks host, key, ports and allowed routes without opening a listener',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'doal-relay-check-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  const {key,cert}=hostIdentity();
  const env={...process.env,DOAL_RELAY_HOST:'doal-host',DOAL_RELAY_KEY:path.join(dir,'key'),
    DOAL_RELAY_CERT:path.join(dir,'cert'),DOAL_RELAY_ROUTES:'1'.repeat(64),DOAL_RELAY_PORT:'8443'};
  fs.writeFileSync(env.DOAL_RELAY_KEY,key,{mode:0o600});
  fs.writeFileSync(env.DOAL_RELAY_CERT,cert);
  const check=overrides=>spawnSync(process.execPath,['relay-service/server.mjs','--check'],{
    cwd:path.resolve(import.meta.dirname,'..'),env:{...env,...overrides},encoding:'utf8',timeout:10000
  });
  const good=check({});
  assert.equal(good.status,0,good.stderr);
  assert.match(good.stdout,/validated/);
  for(const invalid of [{DOAL_RELAY_HOST:'wrong.invalid'},{DOAL_RELAY_ROUTES:'invalid'},{DOAL_RELAY_PORT:'65536'}])
    assert.equal(check(invalid).status,1);
  fs.writeFileSync(env.DOAL_RELAY_KEY,hostIdentity().key);
  assert.equal(check({}).status,1);
});
