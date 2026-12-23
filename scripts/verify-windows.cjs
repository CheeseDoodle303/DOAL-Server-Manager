const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname,'..');
process.chdir(root);
const flags = new Set(process.argv.slice(2));
const results = [];
const production = flags.has('--production');
const building = production || flags.has('--package');
const resources = [
 'companion-plugin/build/libs/doal-companion-1.1.0.jar',
 'companion-fabric/doal-companion-fabric-live.jar',
 'companion-native/forge/build/libs/doal-companion-forge-1.20.1-1.0.0.jar',
 'companion-native/neoforge/build/libs/doal-companion-neoforge-1.21.1-1.0.0.jar',
];
function check(name,fn){
  console.log('\nRunning',name);
  try { fn(); results.push({name,status:'passed'});return true; }
  catch(e){console.error(e.message);results.push({name,status:e.policyBlocked?'blocked by policy':'failed'});return false;}
}
function run(exe,args){
  const r=spawnSync(exe,args,{stdio:'inherit',windowsHide:true});
  if(r.error)throw r.error;
  if(r.status!==0)throw Error(exe+' exited with '+(r.status??r.signal));
}
function node(...args){run(process.execPath,args)}
function digest(file,algorithm='sha256'){return crypto.createHash(algorithm).update(fs.readFileSync(file)).digest('hex')}
function requireFile(file){if(!fs.statSync(file).isFile())throw Error('Missing '+file)}
function packagedLaunch(){
  const since=Date.now();
  try {node('tests/startup.cjs',...(flags.has('--ui')?['--capture']:[]));}
  catch(e){
    // A failed spawn alone does not prove a policy block. Require a matching event for this executable.
    const evidence=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',[
      '$since=[DateTimeOffset]::FromUnixTimeMilliseconds([long]$env:DOAL_VERIFY_START).LocalDateTime',
      '$match=[regex]::Escape($env:DOAL_VERIFY_FILE.Substring(2))',
      "$event=Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-CodeIntegrity/Operational';StartTime=$since;Id=3033,3077} -ErrorAction SilentlyContinue | Where-Object {$_.Message -match $match} | Select-Object -First 1",
      'if($event){Write-Output $event.Id}'
    ].join('\n')],{encoding:'utf8',windowsHide:true,timeout:15000,env:{...process.env,
      DOAL_VERIFY_START:String(since),DOAL_VERIFY_FILE:path.resolve('out/doal-win32-x64/doal.exe')}});
    if(/^30(33|77)$/.test(evidence.stdout?.trim()??'')){
      e.policyBlocked=true;
      e.message='Windows Application Control blocked the packaged executable. Code Integrity event '+evidence.stdout.trim()+'. Check the signing identity and deployment policy.';
    }
    throw e;
  }
}
function verifyArtifacts(){
  const folder='out/make/squirrel.windows/x64';
  const version=require('../package.json').version;
  const pkg='doal-'+version+'-full.nupkg';
  const file=path.join(folder,pkg);
  const release=fs.readFileSync(path.join(folder,'RELEASES'),'utf8').trim().split(/\r?\n/).map(x=>x.split(/\s+/)).find(x=>x[1]===pkg);
  if(!release || Number(release[2])!==fs.statSync(file).size || release[0].toLowerCase()!==digest(file,'sha1'))
    throw Error('Squirrel package does not match RELEASES');
  for(const source of resources){
    if(!production&&!fs.existsSync(source)){console.warn('Missing optional Companion',source);continue}
    if(digest(source)!==digest(path.join('out/doal-win32-x64/resources',path.basename(source))))
      throw Error('Companion mismatch '+source);
  }
  for(const exe of ['out/doal-win32-x64/doal.exe',path.join(folder,'doal-'+version+' Setup.exe')]){
    requireFile(exe);
    console.log('SHA256',exe,digest(exe));
    const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      '$s=Get-AuthenticodeSignature -LiteralPath $env:DOAL_VERIFY_FILE\nWrite-Output $s.Status\nif($s.Status -ne "Valid" -or $s.SignerCertificate.Thumbprint -ne $env:DOAL_SIGN_THUMBPRINT){exit 1}'],
      {env:{...process.env,DOAL_VERIFY_FILE:path.resolve(exe)},stdio:'inherit',windowsHide:true});
    if(production && result.status!==0)throw Error('Missing or unexpected signing identity for '+exe);
  }
}
if(!flags.has('--artifacts-only')){
  check('TypeScript',()=>node('node_modules/typescript/bin/tsc','--noEmit'));
  check('Regression inventory and TLS',()=>node('scripts/regression.cjs'));
  const rendered=check('Renderer',()=>node('node_modules/vite/bin/vite.js','build','--base','./','--outDir','.vite/companion-test/renderer/test'));
  if(rendered){
    for(const suite of ['accounts','dashboard','players','engine','companion'])check(suite,()=>node('tests/run-companion.cjs','--'+suite));
    for(const [i,loader] of ['forge','neoforge'].entries()){
      if(fs.existsSync(resources[2+i]))check(loader+' installation',()=>node('tests/run-companion.cjs','--native-'+loader));
      else console.warn('Missing native artifact',resources[2+i]);
    }
    if(process.env.DOAL_FABRIC_TEST_SERVER)check('Fabric',()=>node('tests/run-companion.cjs','--fabric'));
    if(process.env.DOAL_PLAYER_SERVER)check('Live player',()=>node('tests/run-companion.cjs','--live-player'));
    if(flags.has('--profile'))check('Electron metrics',()=>node('tests/run-companion.cjs','--profile'));
  }
  if(rendered&&flags.has('--ui')){
    const previous=process.env.DOAL_AUDIT_SCALE;
    for(const scale of ['1','1.25','1.5']){
      process.env.DOAL_AUDIT_SCALE=scale;
      check('UI '+Number(scale)*100+'%',()=>node('tests/run-companion.cjs','--ui-audit'));
    }
    process.env.DOAL_AUDIT_SCALE='1';
    check('Interactive UI forms',()=>node('tests/run-companion.cjs','--ui-audit','--actions'));
    if(previous===undefined)delete process.env.DOAL_AUDIT_SCALE;
    else process.env.DOAL_AUDIT_SCALE=previous;
  }
  if(flags.has('--profile'))check('I/O and TLS metrics',()=>node('tests/profile-io.mjs'));
  if(flags.has('--profile'))check('Transfer throughput',()=>node('tests/profile-transfer.mjs'));
  if(process.env.DOAL_RELAY_KEY)check('Relay configuration',()=>node('relay-service/server.mjs','--check'));
  if(flags.has('--dev'))check('Development startup',()=>node('tests/startup.cjs','--dev'));
}
if(building||flags.has('--artifacts-only')){
  let ready=true;
  if(production)ready=check('Release prerequisites',()=>{
    resources.forEach(requireFile);
    if(!process.env.DOAL_SIGN_THUMBPRINT || !process.env.DOAL_UPDATE_FEED?.trim())throw Error('Configure the signing thumbprint and update feed.');
    if(results.some(r=>r.status!=='passed'))throw Error('Resolve test failures before a production build.');
  });
  if(ready&&!flags.has('--artifacts-only'))ready=check('Squirrel installer',()=>node('node_modules/@electron-forge/cli/dist/electron-forge.js','make'));
  if(ready){
    check(production?'Contents and trusted signatures':'Contents and signature inventory',verifyArtifacts);
    check('Packaged launch and restart',packagedLaunch);
  }
}
console.table(results);
if(results.some(r=>r.status!=='passed'))process.exitCode=1;
