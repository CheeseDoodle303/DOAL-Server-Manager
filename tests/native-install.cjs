const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');

module.exports=async({server,js,loader})=>{
  const installer=loader==='forge'?'forge-1.20.1-47.4.10-installer.jar':'neoforge-21.1.200-installer.jar';
  const source=path.resolve('companion-native',loader,'build/libs',
    loader==='forge'?'doal-companion-forge-1.20.1-1.0.0.jar':'doal-companion-neoforge-1.21.1-1.0.0.jar');
  const invoke=(method,...args)=>js('window.doal.'+method+'(...'+JSON.stringify([server.id,...args])+')');
  // Simulate a selected installer without running any downloaded installer code.
  fs.writeFileSync(path.join(server.path,installer),'',{flag:'wx'});
  assert.equal((await invoke('setActiveServerJar',installer)).ok,true);
  const result=await invoke('installCompanionPlugin');
  assert(result.ok);
  assert(fs.readFileSync(source).equals(fs.readFileSync(path.join(server.path,'mods','DOALCompanion.jar'))));
  const config=fs.readFileSync(path.join(server.path,'config','doal-companion.properties'),'utf8');
  const read=key=>config.split(/\r?\n/).find(line=>line.startsWith(key+'=')).slice(key.length+1);
  assert.match(read('base-url'),/^http:\/\/127\.0\.0\.1:\d+$/);
  const headers={'X-DOAL-Server':server.id,'X-DOAL-Session':randomUUID(),Authorization:'Bearer '+read('token')};
  const post=async(route,body)=>fetch(read('base-url')+'/v1/'+route,{method:'POST',headers,body:JSON.stringify({serverId:server.id,...body})});
  const uuid=randomUUID();
  assert.equal((await post('heartbeat',{pluginVersion:'1.0.0-'+loader,playersOnline:1,players:[{uuid,name:'Alex',world:'world'}]})).status,200);
  const image='data:image/jpeg;base64,'+Buffer.from([255,216,255,192,0,8,8,0,16,0,16,1,255,217]).toString('base64');
  const sender={playerName:'Alex',playerUuid:uuid};
  assert.equal((await post('pov/frame',{...sender,image})).status,200);
  assert.equal((await invoke('getLastPOVFrame',uuid)).dataUrl,image);
  assert.equal((await post('pov/frame',{...sender,stopped:true})).status,200);
  assert.equal(await invoke('getLastPOVFrame',uuid),null);
  console.log(loader+' installation, simulated heartbeat and frame revocation passed');
};
