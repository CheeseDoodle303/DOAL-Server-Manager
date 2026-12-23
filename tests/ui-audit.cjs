// Runs only via the isolated Electron integration harness, never against a registered user folder.
const {nativeImage} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {setTimeout:delay} = require('node:timers/promises');
const scale = Number(process.env.DOAL_AUDIT_SCALE || '1');
const auditDir = path.resolve('.cache','ui',Date.now()+'-'+scale);
const report = [];
let sheets = [];
const user = {name:'Review member', password:'isolated-mock-password'};
const uuid = randomUUID();
exports.configure = app=>{
  if(![1,1.25,1.5].includes(scale))throw Error('Invalid scale');
  app.commandLine.appendSwitch('force-device-scale-factor',String(scale));
  fs.mkdirSync(auditDir,{recursive:true});
  console.log('Screenshots',auditDir);
};
exports.seed = (server,profile)=>{
  server.name='Northwoods-survival-and-building-community-2026';
  fs.writeFileSync(path.join(server.path,'server.properties'),'motd=Northwoods survival\nmax-players=45\n');
  fs.writeFileSync(path.join(server.path,'guide-'+'a'.repeat(95)+'.txt'),'Welcome to the server.\n');
  const dir = path.join(profile,'player-history');
  fs.mkdirSync(dir);
  const now=Date.now(), name='WoodlandRanger42';
  fs.writeFileSync(path.join(dir,server.id+'.json'),JSON.stringify({players:{[uuid]:{name,uuid,
    firstSeen:now-3600000,lastSeen:now,totalPlaytimeMs:3600000,notes:'Welcome.',sessions:[
      {joinedAt:now-3600000,leftAt:now,durationMs:3600000}]}}}));
  fs.writeFileSync(path.join(server.path,'usercache.json'),JSON.stringify([{uuid,name}]));
  const stats = path.join(server.path,'world','stats');
  fs.mkdirSync(stats,{recursive:true});
  fs.writeFileSync(path.join(stats,uuid+'.json'),JSON.stringify({stats:{custom:{jump:4}}}));
};
function renderSheet(){
  if(!sheets.length)return;
  const w=480,h=330,columns=3,canvas=Buffer.alloc(w*h*columns*Math.ceil(sheets.length/columns)*4,30);
  for(let i=3;i<canvas.length;i+=4)canvas[i]=255;
  for(const [i,img] of sheets.entries()){
    const {width,height}=img.getSize();
    const bytes=img.toBitmap();
    for(let row=0;row<height;row++)
      bytes.copy(canvas,((Math.floor(i/columns)*h+row)*columns*w+(i%columns)*w)*4,row*width*4,(row+1)*width*4);
  }
  fs.writeFileSync(path.join(auditDir,'sheet-'+report.length+'.png'),nativeImage.createFromBitmap(canvas,{
    width:w*columns,height:h*Math.ceil(sheets.length/columns),scaleFactor:1}).toPNG());
  sheets=[];
}
async function capture({win,js},name){
  win.webContents.invalidate();
  await delay(300);
  const meta=await js(`(()=>{
    const shown=e=>e.checkVisibility({visibilityProperty:true})&&e.getClientRects().length>0;
    const label=e=>(e.getAttribute('aria-label')||e.title||e.innerText||e.name||e.placeholder||e.tagName).trim().slice(0,50);
    const all=[...document.querySelectorAll('button,summary,select,input,textarea,[role="button"]')].filter(shown);
    const controls=all.map(label);
    const missing=all.filter(e=>!e.labels?.length && !e.getAttribute('aria-label')&&!e.title&&!e.getAttribute('aria-labelledby')&&(!e.textContent?.trim()||e.matches('select,textarea'))).map(e=>e.outerHTML.split('>')[0].slice(0,96));
    const spill=[...document.querySelectorAll('body *')].filter(e=>shown(e)&&e.clientWidth&&e.scrollWidth>e.clientWidth+3&&!e.matches('input,textarea,svg,*[hidden]')&&getComputedStyle(e).overflowX==='visible').slice(0,18).map(e=>e.tagName+'.'+e.className+':'+(e.scrollWidth-e.clientWidth));
    return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth-innerWidth,controls,missing,spill,
      headings:[...document.querySelectorAll('h1,h2,h3,h4')].filter(shown).map(e=>e.innerText.slice(0,75))};
  })()`);
  const snap=await win.webContents.capturePage(undefined,{stayHidden:true});
  if(snap.isEmpty())throw Error('Empty capture for '+name);
  const file=String(report.length+1).padStart(3,'0')+'-'+name;
  fs.writeFileSync(path.join(auditDir,file+'.png'),snap.toPNG());
  const normal=nativeImage.createFromBuffer(snap.toPNG());
  const size=normal.getSize();
  sheets.push(normal.resize(size.width/size.height>478/328?{width:478}:{height:328}));
  report.push({file,...meta});
  fs.writeFileSync(path.join(auditDir,'audit.json'),JSON.stringify(report,null,2));
  if(sheets.length===9)renderSheet();
}
exports.live=async ctx=>{
 const {js,win,client,waitFor,provider}=ctx;
 fs.mkdirSync(auditDir,{recursive:true});
 console.log('Screenshots',auditDir);
 win.showInactive();
 const shot=name=>capture(ctx,provider.toLowerCase()+'-'+name);
 for(const [index,view] of [[0,'inventory'],[41,'ender']]){
   await js(`(()=>{const b=document.querySelectorAll('.doal-slot-grid button')[${index}];b.click();b.scrollIntoView({block:'center'})})()`);
   await shot(view);
 }
 await js("document.querySelector('.server-workspace-heading button').click()");
 await waitFor(()=>js("!!document.querySelector('.server-management-tab[aria-label=Companion]')"),'Cannot return from player view');
 await js("document.querySelector('.server-management-tab[aria-label=Companion]').click()");
 const viewer=`[...document.querySelectorAll('button:enabled')].find(b=>b.innerText==='Open viewer')`;
 await waitFor(()=>js('!!'+viewer),'Viewer unavailable');
 await js(viewer+".click()");
 await js("document.querySelector('.companion').scrollIntoView({block:'start'})");
 await shot('pov-idle');
 // Only the test player, connected to the disposable loopback world, opts in.
 const preview="document.querySelector('img[alt=\"Shared Minecraft terrain preview\"]')";
 client.chat('/doalpov');
 try {
   await waitFor(()=>js('!!'+preview+'?.naturalWidth'),'No terrain frame after test player opt-in',25000);
   await shot('pov-enabled');
 } finally {client.chat('/doalpov');}
 await waitFor(()=>js('!'+preview),'Terrain view remained after player opt-out',12000);
 await shot('pov-ended');
 await js("[...document.querySelectorAll('button')].find(b=>b.innerText==='Close viewer').click()");
 await waitFor(()=>js('!!'+viewer),'Viewer did not close');
 renderSheet();
 console.log('Player terrain opt-in, rendering and revocation passed');
};
exports.setup=async ctx=>{
  ctx.win.showInactive();
  await capture(ctx,'setup');
  if(scale===1){
    // A separate renderer without a preload reproduces the missing-bridge recovery screen.
    const {BrowserWindow}=require('electron');
    const win=new BrowserWindow({width:850,height:600,show:false,webPreferences:{
      contextIsolation:true,nodeIntegration:false,sandbox:true
    }});
    try{
      await win.loadFile(path.resolve('.vite/companion-test/renderer/test/index.html'));
      const js=code=>win.webContents.executeJavaScript(code);
      await capture({win,js},'bridge-error');
      if(!await js("document.activeElement?.textContent==='Reload DOAL'"))throw Error('Recovery action not focused');
      const loaded=new Promise(resolve=>win.webContents.once('did-finish-load',resolve));
      await js("document.querySelector('button').click()").catch(()=>{});
      await loaded;
    }finally{win.destroy()}
  }
};
async function pairLoopback({js,until,server,owner},{shot,click}){
  const net=require('node:net');
  const port=await new Promise((resolve,reject)=>{
    const probe=net.createServer();
    probe.once('error',reject);
    probe.listen(0,'127.0.0.1',()=>{const {port}=probe.address();probe.close(()=>resolve(port))});
  });
  const ipc=(method,operation,data)=>js('window.doal.'+method+'('+JSON.stringify(operation)+','+JSON.stringify(data)+')');
  await ipc('remoteHost','start',{address:'127.0.0.1',port,auto:false});
  try{
    const {pair}=await ipc('remoteHost','pair',{name:owner.name});
    await ipc('remoteClient','connect',{name:owner.name,password:owner.password,device:'Audit client',bundle:pair});
    await click('.remote-entry');
    await until("!!document.querySelector('.remote-nav')");
    await click('.remote-nav button','Connect to host');
    await until("!!document.querySelector('.remote-server')");
    await shot('paired-client');
    await click('.remote-server');
    await until("!!document.querySelector('.remote-workspace .remote-nav')");
    const tabs=await js("[...document.querySelectorAll('.remote-workspace .remote-nav button')].map(b=>b.innerText)");
    if(!tabs.length)throw Error('No remote tabs found');
    for(const name of tabs){
      if(!await click('.remote-workspace .remote-nav button',name))continue;
      await js("document.querySelector('.remote-workspace .remote-nav').scrollIntoView({block:'start'})");
      await shot('remote-'+name.replace(/[^a-z]/gi,'-').toLowerCase());
    }
    await ipc('remoteHost','stop');
    await click('.remote-actions button','Reconnect / refresh');
    await delay(500);
    await shot('disconnected');
    await click('.remote-top button');
  }finally{
    await ipc('remoteClient','disconnect');
    if((await ipc('remoteHost','state')).running)await ipc('remoteHost','stop');
  }
}
exports.run=async ctx=>{
 const {win,js,until,server}=ctx;
 const shot=name=>capture(ctx,name);
 const click=async (selector,label)=>{
   const found=await js(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(selector)})].find(b=>b.getClientRects().length&&!b.disabled&&(${label===undefined}||b.textContent.trim()===${JSON.stringify(label)}||b.getAttribute('aria-label')===${JSON.stringify(label)}));if(!b)return false;b.click();return true})()`);
   if(!found)console.log('Unavailable',selector,label||'');
   await delay(110);
   return found;
 };
 const reveal=async expression=>{
   await js(`(()=>{const e=${expression};if(!e)return false;e.scrollIntoView({block:'center',behavior:'instant'});return true})()`);
   await delay(120);
 };
 const scrollTop=()=>js("window.scrollTo({top:0,behavior:'instant'})");
 const focusHeading=title=>reveal(`[...document.querySelectorAll('summary,h2,h3,h4')].find(e=>e.innerText.includes('${title}'))`);
 const top=async name=>{await scrollTop();return click('.top-tab',name)};
 const expand=async title=>js(`(()=>{const s=[...document.querySelectorAll('summary')].find(e=>e.innerText.includes('${title}'));if(!s)return false;if(!s.parentElement.open)s.click();s.scrollIntoView({block:'start',behavior:'instant'});return true})()`);
 const key=keyCode=>{for(const type of ['keyDown','keyUp'])win.webContents.sendInputEvent({type,keyCode});};
 const tab=name=>click('.server-management-tab',name);
 const enter=async(selector,value)=>{
    await js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});
      if(!el||el.disabled)throw Error('Input unavailable');
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)});
      el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))})()`);
    await delay(110);
 };
 const account=(action,data)=>js('window.doal.accountAction('+JSON.stringify(action)+','+JSON.stringify(data)+')');
 await account('add',{...user,role:'custom',serverIds:[]});
 const member=(await account('details')).accounts.find(a=>a.name===user.name);
 await account('server-permissions',{id:member.id,serverId:server.id,assigned:true,grants:['view','players']});
 if(process.argv.includes('--actions')){
   const assert=require('node:assert/strict');
   const button=async(name,selector='button')=>assert(await click(selector,name),'Missing action '+name);
   const contains=text=>until('document.body.innerText.includes('+JSON.stringify(text)+')');
   const focus=async selector=>js('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"center"})');
   await top('Servers');
   await enter('[aria-label="Search servers"]','unmatched example');
   await until("!document.querySelector('.server-row-button')");
   await shot('no-matches');
   await enter('[aria-label="Search servers"]','Northwoods');
   await until("document.querySelectorAll('.server-row-button').length===1");
   await click('.server-row-button');
   await until("!!document.querySelector('.server-management-tab')");
   await tab('Files');
   await until("!!document.querySelector('[aria-label=\"Item name\"]')");
   await enter('[aria-label="Item name"]','Building guide.txt');
   await button('New file');
   await contains('Created Building guide.txt');
   await button('Building guide.txt','.storage-row button');
   await until("!!document.querySelector('textarea[aria-label=\"File contents\"]')");
   await enter('textarea[aria-label="File contents"]','First line');
   await enter('[aria-label="Find text"]','First');
   await enter('[aria-label="Replacement text"]','Last');
   // Scope both responses to this exact draft prompt. Reject any unexpected confirmation.
   for(const accept of [false,true]){
     await js(`window.__originalConfirm=window.confirm;window.confirm=question=>{window.__asked=question;return question==='Replace all exact matches in this draft?'&&${accept}};void 0`);
     try{
       await button('Replace all');
       assert.equal(await js('window.__asked'),'Replace all exact matches in this draft?');
       assert.equal(await js("document.querySelector('textarea[aria-label=\"File contents\"]').value"),accept?'Last line':'First line');
     }finally{await js('window.confirm=window.__originalConfirm;delete window.__asked;delete window.__originalConfirm;void 0')}
   }
   await focus('[aria-label="File contents"]');await shot('dirty-editor');
   await button('Save');
   await contains('Saved Building guide.txt');
   assert.equal(fs.readFileSync(path.join(server.path,'Building guide.txt'),'utf8'),'Last line');
   await enter('[aria-label="Item name"]','Server guides');
   await button('New folder');
   await contains('Created Server guides');
   await button('Server guides/','.storage-row button');
   await shot('empty-folder');
   await button('Root');
   await button('Refresh');
   await tab('Permissions');
   await until("!!document.querySelector('[aria-label=\"Role name\"]')");
   await enter('[aria-label="Role name"]','Review role');
   await button('Save role');
   await until("[...document.querySelectorAll('option')].some(o=>o.textContent==='Review role')");
   await shot('role-created');
   await tab('Mods & Plugins');
   await contains('Browse Modrinth');
   await expand('Repository history');
   await shot('repository-history');
   await tab('Players');
   await until("!!document.querySelector('.player-directory-item')");
   await click('.player-directory-item');
   await button('Notes','[role=tab]');
   await enter('[aria-label="Player notes"]','Audited local note');
   await button('Save notes');
   await contains('Notes saved.');
   await focus('[aria-label="Player notes"]');
   await shot('notes-saved');
   await top('Settings');
   await enter('.preferences select','light');
   await until("document.documentElement.dataset.scheme==='light'");
   await shot('light-theme');
   await enter('.preferences select','dark');
   await until("document.documentElement.dataset.scheme==='dark'");
   await click('.account-button');
   await button('Manage accounts','.account-menu button');
   await button('People','.account-tabs button');
   await button('Invite');
   await enter('.account-form input[name=name]','Invite fixture');
   await button('Generate invitation');
   await until("document.querySelector('.account-invite input')?.value.length===64");
   // Never photograph an enrollment code. Reload clears the ephemeral display.
   await js("location.reload()");
   await delay(900);
   await until("!!document.querySelector('.top-navigation')");
   await shot('reloaded');
   renderSheet();
   console.log('Search, local file mutations, role, repository, notes, theme, invitation and reload passed');
   return;
 }
 await shot('dashboard');
 await js("window.dispatchEvent(new CustomEvent('doal-notification',{detail:{category:'Test',message:'Backup complete',serverId:''}}));void 0");
 await click('.activity-center button[aria-expanded]');
 await shot('notifications');
 await click('.activity-center button[aria-expanded]');
 await click('[aria-label="Toggle server sidebar"]');
 await shot('compact');
 await click('[aria-label="Toggle server sidebar"]');
 await click('.account-button');
 await shot('account-menu');
 await js("document.querySelector('.account-menu button').focus()");
 key('Escape');
 await until("!document.querySelector('.account-menu')&&document.activeElement===document.querySelector('.account-button')");
 await click('.account-button');
 await click('.account-menu button','Manage accounts');
 await shot('accounts');
 for(const name of ['People','Sessions','Activity']){
   if(await click('.account-tabs button',name))await shot('accounts-'+name.toLowerCase());
   if(name==='People'){
     if(await click('button','Invite'))await shot('invite-form');
     if(await click('button','Create account'))await shot('create-account');
   }
 }
 await top('Settings');
 await shot('app-settings');
 await expand('Notification categories');
 await shot('notification-settings');
 await reveal("document.querySelector('.preferences')?.parentElement?.lastElementChild");
 await js("window.scrollTo(0,document.documentElement.scrollHeight)");
 await shot('desktop-settings');
 await scrollTop();
 await click('.remote-entry');
 await until("!!document.querySelector('dialog.remote-overlay:modal')");
 await click('.remote-nav button','Connect to host');
 await shot('remote-client');
 key('Escape');
 await until("!document.querySelector('.remote-overlay')");
 await click('.remote-entry');
 await until("!!document.querySelector('.remote-nav')");
 await click('.remote-nav button:last-child');
 await shot('remote-host');
 await js("document.querySelector('.remote-shell').scrollTop=10000");
 await shot('connection-diagnostics');
 await click('.remote-top button');
 if(scale===1)await pairLoopback(ctx,{shot,click,account});

 await top('Servers');
 await shot('servers');
 const openCreate=await js(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/create server|new server/i.test(b.innerText));b?.click();return !!b})()`);
 if(openCreate){
   await until("!!document.querySelector('dialog:modal button')");
   await shot('creation');
   await until("document.querySelectorAll('dialog select')[1]?.options.length>0||document.querySelector('dialog')?.innerText.includes('Retry')",20000).catch(()=>{});
   await shot('version-selector');
   await click('dialog button','Close');
   await until("!document.querySelector('dialog:modal')");
 }
 await click('.server-row-button');
 await until("!!document.querySelector('.server-management-tab')");
 const sections=await js("[...document.querySelectorAll('.server-management-tab')].map(b=>b.getAttribute('aria-label')||b.innerText.trim())");
 const slug=s=>s.toLowerCase().replace(/[^a-z]+/g,'-');
 for(const layout of ['normal','minimum','maximized']){
   if(layout==='minimum'){
     if(win.isMaximized())win.unmaximize();
     for(let i=0;i<4;i++){
       win.setSize(850,600);
       await delay(340);
       if(await js("innerWidth<=850&&innerHeight<=600"))break;
     }
     await until("innerWidth<=850&&innerHeight<=600");
   }
   if(layout==='maximized'){
     win.maximize();
     await until('innerWidth>1200&&innerHeight>600');
     if(!win.isMaximized())throw Error('Window did not maximize');
   }
   for(const section of [...sections.filter(s=>s!=='Players'),'Players']){
     if(!await tab(section))continue;
     await scrollTop();
     await shot(layout+'-'+slug(section));
     if(layout==='normal'){
       if(section==='Files'){
         await click('.storage-row button','Actions');
         await js("window.scrollTo(0,document.documentElement.scrollHeight)");
         await shot('file-actions');
         await click('.storage-row button','server.properties');
         await reveal("document.querySelector('textarea[aria-label=\"File contents\"]')");
         await shot('file-editor');
       }
       if(section==='Console'){
         await expand('Launch settings');await shot('launch-settings');
         await expand('Historical logs');await shot('diagnostics');
         await expand('Saved commands');await shot('commands');
       }
       if(section==='Automation'){
         await focusHeading('Scheduled tasks');await shot('schedule');
         if(await expand('Additional actions'))await shot('action-chain');
         if(await expand('Discord webhooks'))await shot('discord-webhooks');
         if(await expand('Discord relay'))await shot('discord');
         await js("window.scrollTo(0,document.documentElement.scrollHeight)");await shot('automation-end');
       }
       if(['Permissions','Settings','Backups','Mods & Plugins','Companion'].includes(section)){
         await js("window.scrollTo(0,document.documentElement.scrollHeight)");
         await shot(slug(section)+'-lower');
       }
       await scrollTop();
     }
     if(section==='Players'&&await click('.player-directory-item')){
       await shot(layout+'-player-profile');
       await js("document.querySelector('[role=tab][aria-selected=true]').focus()");
       key('Right');
       await until("document.querySelector('[role=tab][aria-selected=true]')?.innerText==='Inventory'");
       key('Left');
       await until("document.querySelector('[role=tab][aria-selected=true]')?.innerText==='Overview'");
       if(layout!=='maximized')for(const name of ['Inventory','Statistics','History','Notes','Access','Effects']){
         if(await click('button',name))await shot(layout+'-player-'+name.toLowerCase());
       }
     }
   }
   await top('Dashboard');await shot(layout+'-overview');
   if(layout==='minimum'){
     await click('.remote-entry');
     await until("!!document.querySelector('dialog.remote-overlay:modal')");
     await shot('minimum-host');
     await click('.remote-nav button','Connect to host');
     await shot('minimum-client');await click('.remote-top button');
   }
   await top('Settings');await shot(layout+'-preferences');
   await top('Servers');await shot(layout+'-servers');
   await click('.server-row-button');
   await until("!!document.querySelector('.server-management-tab')");
 }
 win.unmaximize();
 await delay(260);
 win.setSize(1200,800);
 await click('.account-button');await click('.account-menu button','Sign out');
 await until("!!document.querySelector('.account-welcome form')");
 await shot('sign-in');
 await click('button','I have an invitation');
 await shot('invitation');
 await click('button','Back to sign in');
 const login=pass=>js(`(()=>{const f=document.querySelector('.account-welcome form');f.elements.name.value=${JSON.stringify(user.name)};f.elements.password.value=${JSON.stringify(pass)};f.requestSubmit()})()`);
 await login('invalid-review-password');
 await delay(400);
 await shot('login-error');
 await login(user.password);
 await until("!!document.querySelector('.server-row-button')");
 await shot('restricted');
 await click('.server-row-button');
 await shot('restricted-server');
 if(report.some(r=>r.file.includes('-minimum-')&&(r.width>850||r.height>600)))throw Error('Incorrect minimum size');
 if(report.some(r=>r.overflow>0))throw Error('Page-level horizontal overflow detected');
 if(report.some(r=>Math.abs(r.dpr-scale)>.01))throw Error('Wrong device scale');
 console.log('Rendered sizes', [...new Set(report.map(r=>r.width+'x'+r.height))].join(', '));
 renderSheet();
 console.log('Audited',report.length,'views at scale',scale);
};
