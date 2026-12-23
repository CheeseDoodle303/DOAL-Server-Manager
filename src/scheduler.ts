import {randomUUID} from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

export const actions=['start','stop','restart','backup','retention','command','announce'] as const
export type Action=typeof actions[number]
export const conditions=['always','running','stopped','empty'] as const
export type Condition=typeof conditions[number]
export type Step={action:Action|'notify';argument:string}
export type Draft={condition?:Condition;action:Action;argument:string;next:number;minutes:number;steps?:Step[]}
export type Job=Draft & {id:string;serverId:string;enabled:boolean;running:boolean;last:number|null;result:string;attempts:number}
export type Change={op:'add';draft:Draft}|{op:'edit';id:string;draft:Draft}|{op:'disable'|'enable'|'remove'|'retry';id:string}
export type Notice={serverId:string;category:string;message:string}

export function validateStep(s:Step):Step{
 if(!s||(!actions.includes(s.action as Action)&&s.action!=='notify')||typeof s.argument!=='string'||s.argument.length>450||/[\r\n\0]/.test(s.argument))throw Error('Invalid action or text.')
 if(['command','announce','notify'].includes(s.action)&&!s.argument.trim())throw Error('Enter action text.')
 if(s.action==='retention'&&(!/^\d{1,4}$/.test(s.argument)||Number(s.argument)<1||Number(s.argument)>1000))throw Error('Keep between 1 and 1000 backups.')
 if(s.action==='command'&&/\b(password|passwd|token|login|register|authme|secret)\b/i.test(s.argument))throw Error('Do not store credentials in automation text.')
 return {action:s.action,argument:['command','announce','retention','notify'].includes(s.action)?s.argument.trim():''}
}
function validate(d:Draft){
 if(d?.condition!==undefined&&!conditions.includes(d.condition))throw Error('Invalid task condition.')
 if(!d||!actions.includes(d.action)||!Number.isSafeInteger(d.next)||d.next<1||d.next>8640000000000000||
 !Number.isInteger(d.minutes)||d.minutes<0||d.minutes>525600)throw Error('Invalid schedule or time.')
 if(typeof d.argument!=='string'||d.argument.length>450||/[\r\n\0]/.test(d.argument)||
 (['command','announce'].includes(d.action)&&!d.argument.trim()))throw Error('Use one line of up to 450 characters.')
 if(d.action==='retention'&&(!/^\d{1,4}$/.test(d.argument)||Number(d.argument)<1||Number(d.argument)>1000))throw Error('Keep between 1 and 1000 backups.')
 if(d.steps!==undefined&&(!Array.isArray(d.steps)||d.steps.length<1||d.steps.length>8))throw Error('Choose 1–8 chain actions.')
 if(d.steps)d.steps.forEach(validateStep)
 if(d.action==='command'&&/\b(password|passwd|token|login|register|authme|secret)\b/i.test(d.argument))throw Error('Do not store credentials in scheduled commands.')
}
export async function atomicJson(file:string,value:unknown){
 await fs.mkdir(path.dirname(file),{recursive:true})
 const tmp=file+'.'+randomUUID()+'.tmp'
 try{
  await fs.writeFile(tmp,JSON.stringify(value,null,2),{mode:0o600,flag:'wx'})
  await fs.rename(tmp,file)
 }finally{await fs.rm(tmp,{force:true}).catch(()=>{})}
}
export async function readJson<T>(file:string,fallback:T):Promise<T>{
 try{return JSON.parse(await fs.readFile(file,'utf8'))}
 catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return fallback
 throw Error('Cannot read '+path.basename(file)+'. Existing data preserved.',{cause:error})}
}
export class Scheduler{
 private jobs:Job[]=[]
 private chain=Promise.resolve()
 private timer?:NodeJS.Timeout
 private closed=false
 private initialized=false
 private file:string;private perform:(task:Job)=>Promise<string>;private notify:(event:Notice)=>void;
 constructor(file:string,perform:(task:Job)=>Promise<string>,notify:(event:Notice)=>void){this.file=file;this.perform=perform;this.notify=notify;}
 private transaction<T>(fn:(copy:Job[])=>T){
   const result=this.chain.then(async()=>{
    if(!this.initialized)throw Error('Scheduler unavailable. Check the schedule file.')
    const copy=structuredClone(this.jobs)
    const value=fn(copy)
    await atomicJson(this.file,copy)
    this.jobs=copy
    return value
   })
   this.chain=result.then(()=>{},()=>{})
   return result
 }
 async init(){
  const saved=await readJson<Job[]>(this.file,[])
  if(!Array.isArray(saved)||saved.length>1000)throw Error('Invalid schedule file.')
  const keys=new Set()
  for(const j of saved){
   validate(j)
   if(typeof j.serverId!=='string'||typeof j.id!=='string'||keys.has(j.id)||typeof j.enabled!=='boolean'||typeof j.running!=='boolean'||typeof j.result!=='string'||!Number.isInteger(j.attempts))throw Error('Invalid schedule entry.')
   keys.add(j.id)
   if(j.running){j.running=false;j.enabled=false;j.result='Interrupted. Check the server before retrying.'}
  }
  this.jobs=saved
  this.initialized=true
  if(saved.length)await this.transaction(()=>{})
 }
 start(){
  if(!this.initialized||this.closed||this.timer)return
  this.timer=setInterval(()=>void this.tick().catch(()=>this.notify({serverId:'',category:'automation',message:'Scheduler could not persist a change. Check disk space.'})),2000)
  this.timer.unref()
 }
 close(){this.closed=true;clearInterval(this.timer)}
 list(id:string){
  if(!this.initialized)throw Error('Schedules unavailable. Check the schedule file.')
  return this.jobs.filter(j=>j.serverId===id).sort((a,b)=>a.next-b.next).map(j=>structuredClone(j))
 }
 async change(serverId:string,change:Change){
   await this.transaction(tasks=>{
    if(change.op==='add'||change.op==='edit'){
      const d=change.draft
      validate(d)
      if(d.next<Date.now()-1000)throw Error('Select a future time.')
      const current=change.op==='edit'?tasks.find(j=>j.id===change.id&&j.serverId===serverId):undefined
      if(change.op==='edit'&&(!current||current.running))throw Error('Task is missing or already running.')
      if(!current&&tasks.length>=1000)throw Error('Remove completed tasks before adding more.')
      const job:Job={condition:d.condition??'always',action:d.action,argument:['command','announce','retention'].includes(d.action)?d.argument.trim():'',steps:d.steps?.map(validateStep),minutes:d.minutes,next:d.next,id:current?.id??randomUUID(),serverId,enabled:current?.enabled??true,running:false,last:current?.last??null,result:current?.result??'',attempts:current?.attempts??0}
      if(current)tasks[tasks.indexOf(current)]=job;else tasks.push(job)
    }else{
      const job=tasks.find(j=>j.id===change.id&&j.serverId===serverId)
      if(!job||job.running)throw Error('Task is missing or already running.')
      if(change.op==='remove')tasks.splice(tasks.indexOf(job),1)
      else if(change.op==='disable')job.enabled=false
      else if(change.op==='retry'){job.next=Date.now();job.enabled=true}
      else if(change.op==='enable'){
        if(job.next<=Date.now()){
          if(!job.minutes)throw Error('This time has passed. Choose Run now.')
          job.next+=(1+Math.floor((Date.now()-job.next)/(job.minutes*60000)))*job.minutes*60000
        }
        job.enabled=true
      }else throw Error('Invalid task action.')
    }
   })
   return this.list(serverId)
 }
 async tick(now=Date.now()){
   if(this.closed||!this.initialized||!this.jobs.some(j=>j.enabled&&!j.running&&j.next<=now))return
   const due=await this.transaction(tasks=>{
     const active=new Set(tasks.filter(j=>j.running).map(j=>j.serverId))
     const chosen:Job[]=[]
     for(const j of [...tasks].sort((a,b)=>a.next-b.next)){
       if(!j.enabled||j.next>now||j.running||active.has(j.serverId))continue
       const late=now-j.next>60000
       if(j.minutes)j.next+=(1+Math.floor((now-j.next)/(j.minutes*60000)))*j.minutes*60000
       else j.enabled=false
       j.last=now
       if(late){j.result='Missed while unavailable. Skipped for safety.';continue}
       j.running=true;j.result='Running';j.attempts++
       active.add(j.serverId);chosen.push({...j})
     }
     return chosen
   })
   await Promise.all(due.map(async job=>{
     let result:string
     try{result=this.closed?'Cancelled on exit':await this.perform(job)}
     catch(e){result='Failed. '+(e instanceof Error?e.message:'Operation failed.').slice(0,240)}
     await this.transaction(tasks=>{
       const entry=tasks.find(j=>j.id===job.id)!
       entry.running=false;entry.result=result
     })
     this.notify({serverId:job.serverId,category:'automation',message:job.action+' · '+result})
   }))
 }
}
