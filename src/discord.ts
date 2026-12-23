import {safeStorage} from 'electron'
import {atomicJson,readJson,type Notice} from './scheduler'
export type Relay={channel:string;guild:string;members:string;inbound:boolean;chat:boolean;players:boolean;lifecycle:boolean;backups:boolean}
type Saved=Relay&{encrypted:string}
export type RelayState=Relay&{configured:boolean;health:string}
const defaults:Relay={guild:'',channel:'',members:'',inbound:false,chat:false,players:true,lifecycle:true,backups:true}
const snowflake=/^\d{16,21}$/
const members=(value:string)=>value.split(/[\s,]+/).filter(Boolean)
function validate(c:Relay){
 if(!c||!snowflake.test(c.guild)||!snowflake.test(c.channel)||typeof c.members!=='string'||c.members.length>2000||
   members(c.members).some(v=>!snowflake.test(v))||(c.inbound&&!members(c.members).length)||
   ![c.inbound,c.chat,c.players,c.lifecycle,c.backups].every(v=>typeof v==='boolean'))throw Error('Use numeric Discord server and channel IDs. Inbound relay requires allowed user IDs.')
}
export class DiscordRelay{
 private entries=new Map<string,Saved>()
 private health=new Map<string,string>()
 private cursor=new Map<string,string>()
 private queue=new Map<string,string[]>()
 private busy=new Set<string>()
 private paused=new Map<string,number>()
 private timer?:NodeJS.Timeout
 private ready=false
 private writing=false
 constructor(private file:string,private say:(id:string,text:string)=>Promise<void>,private status:(id:string)=>Promise<string>){}
 async init(){
   const all=await readJson<Record<string,Saved>>(this.file,{})
   if(!all||typeof all!=='object'||Array.isArray(all))throw Error('Invalid Discord settings.')
   for(const [id,conf] of Object.entries(all)){
     validate(conf)
     if(!conf.encrypted||typeof conf.encrypted!=='string')throw Error('Invalid Discord credentials.')
     this.entries.set(id,conf)
   }
   this.ready=true
   this.timer=setInterval(()=>{for(const id of this.entries.keys())void this.flush(id)},5000)
   this.timer.unref()
 }
 close(){clearInterval(this.timer);this.ready=false;this.entries.clear();this.queue.clear()}
 state(id:string):RelayState{
   if(!this.ready)throw Error('Discord settings unavailable. Existing configuration preserved.')
   const c=this.entries.get(id)??defaults
   return {guild:c.guild,channel:c.channel,members:c.members,inbound:c.inbound,chat:c.chat,players:c.players,lifecycle:c.lifecycle,backups:c.backups,configured:this.entries.has(id),health:this.health.get(id)??(this.entries.has(id)?'Configured':'Disconnected')}
 }
 private async request(id:string,c:Saved,endpoint:string,body?:object){
   if(!safeStorage.isEncryptionAvailable())throw Error('OS credential storage unavailable.')
   const token=safeStorage.decryptString(Buffer.from(c.encrypted,'base64'))
   const res=await fetch('https://discord.com/api/v10/channels/'+c.channel+endpoint,{
     method:body?'POST':'GET',headers:{Authorization:'Bot '+token,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(10000),
     body:body?JSON.stringify({...body,allowed_mentions:{parse:[]}}):undefined})
   if(!res.ok){
     const wait=res.status===429?Math.max(5,Number(res.headers.get('retry-after'))||30):60
     this.paused.set(id,Date.now()+wait*1000)
     throw Error('Discord HTTP '+res.status+'. Check the bot, channel and permissions.')
   }
   return res.json()
 }
 async save(id:string,c:Relay|null,token:string){
   if(!this.ready||this.writing)throw Error('Discord configuration unavailable or busy.')
   this.writing=true
   try{
     const copy=new Map(this.entries)
     if(c){
       validate(c)
       if(!safeStorage.isEncryptionAvailable())throw Error('OS credential storage unavailable.')
       if(typeof token!=='string'||token.length>500||/\s/.test(token))throw Error('Invalid bot token.')
       const encrypted=token?safeStorage.encryptString(token).toString('base64'):copy.get(id)?.encrypted
       if(!encrypted)throw Error('Enter a bot token.')
       const next:Saved={guild:c.guild,channel:c.channel,members:c.members,chat:c.chat,inbound:c.inbound,players:c.players,backups:c.backups,lifecycle:c.lifecycle,encrypted}
       const channel=await this.request(id,next,'')
       if(channel.guild_id!==c.guild||![0,5].includes(channel.type))throw Error('Choose a text channel in the selected Discord server.')
       if(next.inbound)await this.request(id,next,'/messages?limit=1')
       copy.set(id,next)
     }else copy.delete(id)
     await atomicJson(this.file,Object.fromEntries(copy))
     this.entries=copy;this.cursor.delete(id);this.queue.delete(id);this.paused.delete(id)
     this.health.set(id,c?'Channel verified':'Disconnected')
     return this.state(id)
   }finally{this.writing=false}
 }
 enqueue({serverId:id,message,category}:Notice){
   const c=this.entries.get(id)
   if(!c||!['chat','players','lifecycle','backups'].includes(category)||!c[category as 'chat'|'players'|'lifecycle'|'backups'])return
   const q=this.queue.get(id)??[]
   q.push(message.slice(0,450));this.queue.set(id,q.slice(-50))
 }
 async postStatus(id:string){
   const c=this.entries.get(id)
   if(!c||Date.now()<(this.paused.get(id)??0))throw Error('Discord is not connected or is rate limited.')
   await this.request(id,c,'/messages',{embeds:[{title:'DOAL Server Management',description:await this.status(id),color:6144200}]})
   return 'Status sent.'
 }
 private async flush(id:string){
   const c=this.entries.get(id)
   if(!c||this.busy.has(id)||Date.now()<(this.paused.get(id)??0))return
   this.busy.add(id)
   try{
     const q=this.queue.get(id)
     if(q?.length){
       const batch=q.splice(0,4)
       await this.request(id,c,'/messages',{content:batch.join('\n')})
     }
     if(c.inbound&&this.entries.get(id)===c){
       const last=this.cursor.get(id)
       const rows=await this.request(id,c,'/messages?limit=25'+(last&&last!=='0'?'&after='+last:''))
       if(this.entries.get(id)!==c)return
       for(const row of rows.reverse()){
         if(!snowflake.test(row.id)||(last&&BigInt(row.id)<=BigInt(last)))continue
         this.cursor.set(id,row.id)
         if(!last||row.webhook_id||row.author?.bot||!members(c.members).includes(row.author?.id)||row.channel_id!==c.channel||typeof row.content!=='string')continue
         if(row.content==='!status'){await this.postStatus(id);continue}
         if(!row.content.startsWith('!say '))continue
         const text=row.content.slice(5).replace(/[\x00-\x1f]/g,' ').trim().slice(0,260)
         const user=String(row.author.username).replace(/[^a-z0-9_.]/gi,'').slice(0,32)
         if(text&&this.entries.get(id)===c)await this.say(id,'[Discord] '+user+': '+text)
       }
       if(!this.cursor.has(id))this.cursor.set(id,'0')
     }
     if(c.inbound||q)this.health.set(id,'Last check '+new Date().toLocaleTimeString())
   }catch{
     this.health.set(id,'Relay failed. Check permissions and server status. Retrying automatically.')
     this.paused.set(id,Math.max(Date.now()+15000,this.paused.get(id)??0))
   }finally{this.busy.delete(id)}
 }
}
