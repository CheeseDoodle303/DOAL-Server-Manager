const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');
const scheduler = require('../src/scheduler.ts');
const {outputText} = ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/desktop.ts'),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}
});
const prefs = {tray:false,startup:false,native:false,updates:false};
function fixture(t, feed='https://updates.invalid/squirrel/', storage=scheduler){
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'doal-desktop-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const logins = [];
  const app = Object.assign(new EventEmitter(),{
    isPackaged:true,getVersion:()=>'1.0.1',getPath:()=>root,setLoginItemSettings:o=>logins.push(o.openAtLogin)
  });
  const updater = Object.assign(new EventEmitter(),{
    checks:0, installs:0,
    setFeedURL({url}){this.feed=url},
    checkForUpdates(){this.checks++},
    quitAndInstall(){this.installs++}
  });
  const out = {};
  const importModule = id=>id==='electron'?{app,autoUpdater:updater}:id==='./scheduler'?storage:require(id);
  new Function('exports','require','process','DOAL_UPDATE_FEED',outputText)(
    out,importModule,{platform:'win32',resourcesPath:root,argv:[]},feed);
  let busy=true;
  const desktop = new out.Desktop(()=>busy);
  return {desktop,updater,root,logins,stop(){busy=false},act:(...args)=>desktop.action({},...args)};
}

test('desktop ignores insecure or credential-bearing update sources',async t=>{
  for(const feed of ['http://updates.invalid/','https://u:p@updates.invalid/','https://updates.invalid/?secret','https://updates.invalid/#tag','bogus']){
    const {desktop,updater,act} = fixture(t,feed);
    await desktop.init();
    assert.equal((await act('check')).feed,false);
    assert.equal(updater.checks,0);
    assert.equal(updater.feed,undefined);
  }
});
test('desktop coalesces checks, retries failures and defers a downloaded update during server activity',async t=>{
  const {desktop,updater,root,act,stop}=fixture(t);
  fs.writeFileSync(path.join(root,'desktop.json'),JSON.stringify({...prefs,updates:true}));
  await desktop.init();
  assert.equal(updater.checks,1);
  await act('check');
  assert.equal(updater.checks,1);
  updater.emit('error',Error('network'));
  await act('check');
  assert.equal(updater.checks,2);
  updater.emit('update-available');
  updater.emit('update-downloaded');
  assert.equal((await act('check')).ready,true);
  assert.equal(updater.checks,2);
  await assert.rejects(act('apply'),/Stop all servers/);
  assert.equal(updater.installs,0);
  stop();
  await act('apply');
  assert.equal(updater.installs,1);
});
test('desktop rolls login startup back when preference persistence fails',async t=>{
  const {desktop,act,logins}=fixture(t,'',{...scheduler,atomicJson:async()=>{throw Error('disk full')}});
  await desktop.init();
  await assert.rejects(act('save',{...prefs,startup:true}),/disk full/);
  assert.deepEqual(logins,[true,false]);
  assert.equal((await act('get')).startup,false);
});
