import {app,autoUpdater,BrowserWindow,Menu,Notification,Tray,shell} from 'electron'
import path from 'node:path'
import fs from 'node:fs/promises'
import {atomicJson,readJson,type Notice} from './scheduler'
declare const DOAL_UPDATE_FEED: string;
export type Preferences={tray:boolean;startup:boolean;native:boolean;updates:boolean}
export type DesktopState=Preferences&{version:string;packaged:boolean;feed:boolean;update:string;ready:boolean}
const defaults={tray:false,startup:false,native:false,updates:false}
function preferences(p:Preferences){
 if(!p||[p.native,p.startup,p.tray,p.updates].some(v=>typeof v!=='boolean'))throw Error('Invalid desktop settings.')
 return {tray:p.tray,startup:p.startup,native:p.native,updates:p.updates}
}
export class Desktop{
 private file=path.join(app.getPath('userData'),'desktop.json')
 private logs=path.join(app.getPath('userData'),'diagnostics')
 private prefs=defaults
 private icon?:Tray
 private feed=false
 private update=''
 private pending=false
 private quitting=false
 private updating=false
 private saving=false
 private lastAlert=0
 private writes=Promise.resolve()
 constructor(private active:()=>boolean){}
 async init(){
   this.prefs=preferences(await readJson(this.file,defaults))
   app.on('before-quit',()=>{this.quitting=true;this.icon?.destroy()})
   if(app.isPackaged&&process.platform==='win32'){
     const file=path.join(process.resourcesPath,'release.json')
     try {
       const bundled = typeof DOAL_UPDATE_FEED === 'string' ? DOAL_UPDATE_FEED : ''
       const feed = bundled || (await readJson(file,{feed:''})).feed
       if (!feed) return
       const url = new URL(feed)
       if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw Error('Invalid update feed')
       autoUpdater.setFeedURL({url:url.href})
       this.feed=true
       autoUpdater.on('error',()=>{this.update='Check failed. Verify the network and update feed.';this.updating=false})
       autoUpdater.on('update-not-available',()=>{this.update='Up to date';this.updating=false})
       autoUpdater.on('update-available',()=>{this.update='Downloading update'})
       autoUpdater.on('update-downloaded',()=>{this.pending=true;this.update='Ready to install';this.updating=false})
       if(this.prefs.updates){
         if(process.argv.includes('--squirrel-firstrun'))setTimeout(()=>this.check(),15000).unref()
         else this.check()
       }
     } catch {
       this.feed=false
       this.update='Update service unavailable. Check the installation and update configuration.'
     }
   }
 }
 attach(win:BrowserWindow){
   this.syncTray(win)
   win.on('close',event=>{
     if(this.icon&&!this.quitting){event.preventDefault();win.hide()}
   })
 }
 private syncTray(win:BrowserWindow){
   if(this.prefs.tray&&!this.icon){
     const root=app.isPackaged?process.resourcesPath:path.join(app.getAppPath(),'assets')
     const icon=new Tray(path.join(root,'doal.ico'))
     const show=()=>{win.show();win.focus()}
     icon.setToolTip('DOAL Server Management')
     icon.setContextMenu(Menu.buildFromTemplate([{label:'Open DOAL',click:show},{label:'Quit DOAL',click:()=>app.quit()}]))
     icon.on('click',show)
     this.icon=icon
   }else if(!this.prefs.tray&&this.icon){this.icon.destroy();this.icon=undefined}
 }
 private check(){
   if(!this.feed||this.updating||this.pending||this.quitting)return
   this.updating=true;this.update='Checking for updates'
   try{autoUpdater.checkForUpdates()}catch{this.updating=false;this.update='Update service unavailable.'}
 }
 record(n:Notice){
   if(this.prefs.native&&Date.now()-this.lastAlert>3000&&Notification.isSupported()){
    this.lastAlert=Date.now()
    try{new Notification({title:'DOAL Server Management',body:n.message.slice(0,180)}).show()}catch{}
   }
   this.writes=this.writes.then(async()=>{
     await fs.mkdir(this.logs,{recursive:true})
     const file=path.join(this.logs,'events.jsonl')
     if(await fs.stat(file).then(s=>s.size>1024*1024,()=>false))await fs.rename(file,file+'.previous')
     await fs.appendFile(file,JSON.stringify({time:new Date().toISOString(),category:n.category,server:n.serverId})+'\n',{mode:0o600})
   }).catch(()=>{})
 }
 async action(win:BrowserWindow,action:string,input?:Preferences):Promise<DesktopState>{
   if(action==='save'&&input){
     if(this.saving)throw Error('Saving preferences.')
     this.saving=true
     const old=this.prefs
     try{
       this.prefs=preferences(input)
       this.syncTray(win)
       if(app.isPackaged&&process.platform==='win32'&&old.startup!==this.prefs.startup)app.setLoginItemSettings({openAtLogin:this.prefs.startup})
       await atomicJson(this.file,this.prefs)
     }catch(e){
       const changed = old.startup!==this.prefs.startup
       this.prefs=old
       this.syncTray(win)
       if(changed&&app.isPackaged&&process.platform==='win32')app.setLoginItemSettings({openAtLogin:old.startup})
       throw e
     }finally{this.saving=false}
   }else if(action==='logs'||action==='folder'){
     const dir=action==='logs'?this.logs:app.getPath('userData')
     await fs.mkdir(dir,{recursive:true})
     const error=await shell.openPath(dir)
     if(error)throw Error(error)
   }else if(action==='check')this.check()
   else if(action==='apply'&&this.pending){
     if(this.active())throw Error('Stop all servers and wait for operations to finish first.')
     this.quitting=true;autoUpdater.quitAndInstall()
   }else if(action!=='get')throw Error('Invalid desktop action.')
   return {...this.prefs,version:app.getVersion(),packaged:app.isPackaged&&process.platform==='win32',feed:this.feed,update:this.update,ready:this.pending}
 }
}
