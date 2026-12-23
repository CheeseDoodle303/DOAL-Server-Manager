import { randomUUID } from 'node:crypto';
import { atomicJson, readJson, conditions, validateStep, type Step, type Condition, type Notice } from './scheduler.ts';

export const triggers = ['started','stopped','crashed','player-joined','player-left','backup-complete','threshold','health-down','health-restored'] as const;
export type Trigger = typeof triggers[number];
export const metrics = ['cpu','memoryMiB','tps','mspt','diskGiB','health','companion'] as const;
export type Metric = typeof metrics[number];
export type RuleDraft = { name:string; trigger:Trigger; condition:Condition; metric?:Metric; cooldown:number; steps:Step[]; enabled:boolean };
export type Rule = RuleDraft & { id:string; last:number|null };
export type Threshold = { metric:Metric; limit:number; consecutive:number; enabled:boolean };
export type Point = { at:number; state:'running'|'starting'|'stopped'|'error'; cpu:number|null; memoryMiB:number|null; players:number|null; tps:number|null; mspt:number|null; diskGiB:number|null; health:number|null; companion:number|null };
export type EventKind = Trigger|'recovery'|'schedule'|'alert'|'configuration'|'manual';
export type Entry = { id:string; at:number; kind:EventKind; title:string; status:'running'|'completed'|'failed'|'skipped'|'info'; result:string; ruleId?:string };
export type Summary = { samples:number; runningSamples:number; observedAvailability:number|null; crashCount:number; cpuAverage:number|null; cpuPeak:number|null; memoryPeak:number|null; tpsAverage:number|null; tpsMinimum:number|null; msptAverage:number|null; playerPeak:number|null; diskFree:number|null; healthChecks:number; healthyChecks:number; latest:Point|null };
export type View = { rules:Rule[]; thresholds:Threshold[]; history:Entry[]; points:Point[]; summary:Summary; active:Metric[]; busy:boolean; notifications:boolean };
export type Change = {op:'save-rule';id?:string;draft:RuleDraft}|{op:'delete-rule'|'run-rule';id:string}|{op:'thresholds';thresholds:Threshold[];notifications:boolean}|{op:'clear-history'};
type Scope = { rules:Rule[]; thresholds:Threshold[]; history:Entry[]; points:Point[]; alarms:Partial<Record<Metric,{count:number;active:boolean;last:number}>>; notifications:boolean; runs:number[] };
type Store = {version:1; servers:Record<string,Scope>};
const day=86400000;
const scope=():Scope=>({rules:[],thresholds:[],history:[],points:[],alarms:{},notifications:true,runs:[]});
function validId(s:unknown):s is string{return typeof s==='string'&&s.length>0&&s.length<=128&&!['__proto__','constructor','prototype'].includes(s);}
function clean(s:string){return s.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,240);}
function validTime(n:unknown):n is number{return typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000;}
function metricNumber(v:unknown){return v===null||typeof v==='number'&&Number.isFinite(v)&&v>=0;}
export function validateRule(d:RuleDraft):RuleDraft{
 if(!d||typeof d.name!=='string'||!d.name.trim()||d.name.length>80||/[\x00-\x1f\x7f]/.test(d.name)||!triggers.includes(d.trigger)||!conditions.includes(d.condition)||!Number.isInteger(d.cooldown)||d.cooldown<60||d.cooldown>86400||typeof d.enabled!=='boolean'||!Array.isArray(d.steps)||d.steps.length<1||d.steps.length>8)throw Error('Invalid rule. Use 1–8 actions and a cooldown of 60–86400 seconds.');
 if(d.metric!==undefined&&(!metrics.includes(d.metric)||d.trigger!=='threshold'))throw Error('Choose a valid threshold metric.');
 const steps=d.steps.map(validateStep);
 // Recovery itself has a dedicated bounded retry policy; avoid rules that start a self-triggering lifecycle loop.
 if(['started','stopped','crashed'].includes(d.trigger)&&steps.some(s=>['start','stop','restart'].includes(s.action)))throw Error('Lifecycle triggers cannot run lifecycle actions. Use the crash retry settings or a scheduled chain.');
 if(d.trigger==='backup-complete'&&steps.some(s=>s.action==='backup'))throw Error('Backup completion cannot trigger another backup.');
 return {name:d.name.trim(),trigger:d.trigger,condition:d.condition,metric:d.metric,cooldown:d.cooldown,enabled:d.enabled,steps};
}
export function validateThresholds(value:Threshold[]):Threshold[]{
 if(!Array.isArray(value)||value.length>metrics.length)throw Error('Invalid thresholds.');
 const seen=new Set<Metric>();
 return value.map(t=>{if(!t||!metrics.includes(t.metric)||seen.has(t.metric)||typeof t.enabled!=='boolean'||!Number.isInteger(t.consecutive)||t.consecutive<1||t.consecutive>10||typeof t.limit!=='number'||!Number.isFinite(t.limit)||t.limit<0||t.limit>1e9||(t.metric==='cpu'&&t.limit>100)||(t.metric==='tps'&&t.limit>20)||(['health','companion'].includes(t.metric)&&t.limit!==1))throw Error('Invalid or duplicate threshold.');seen.add(t.metric);return {metric:t.metric,limit:t.limit,consecutive:t.consecutive,enabled:t.enabled};});
}
export function breached(t:Threshold,p:Point):boolean|null{
 const v=p[t.metric];if(v===null)return null;
 return ['tps','diskGiB','health','companion'].includes(t.metric)?v<t.limit:v>t.limit;
}
export function summarize(points:Point[],history:Entry[],now=Date.now()):Summary{
 const recent=points.filter(p=>p.at>=now-day&&p.at<=now), running=recent.filter(p=>p.state==='running');
 const numbers=(key:'cpu'|'memoryMiB'|'tps'|'mspt'|'players')=>running.flatMap(p=>p[key]===null?[]:[p[key] as number]);
 const avg=(a:number[])=>a.length?a.reduce((s,n)=>s+n,0)/a.length:null;
 const peak=(a:number[])=>a.length?Math.max(...a):null;
 const tps=numbers('tps'), checks=running.filter(p=>p.health!==null),latest=recent.at(-1)??null;
 return {samples:recent.length,runningSamples:running.length,observedAvailability:recent.length?100*running.length/recent.length:null,crashCount:history.filter(e=>e.kind==='crashed'&&!e.ruleId&&e.at>=now-day&&e.at<=now).length,cpuAverage:avg(numbers('cpu')),cpuPeak:peak(numbers('cpu')),memoryPeak:peak(numbers('memoryMiB')),tpsAverage:avg(tps),tpsMinimum:tps.length?Math.min(...tps):null,msptAverage:avg(numbers('mspt')),playerPeak:peak(numbers('players')),diskFree:latest?.diskGiB??null,healthChecks:checks.length,healthyChecks:checks.filter(p=>p.health===1).length,latest};
}
export function recoveryDelay(attempt:number,base:number){return Math.min(600,Math.max(5,base)*2**Math.max(0,attempt-1));}
export function nextRecovery(attempt:number,limit:number,uptimeMs:number){const next=uptimeMs>=600000?1:attempt+1;return next<=limit?next:null;}
export class Operations {
 private state:Store={version:1,servers:Object.create(null)};
 private queue:Promise<unknown>=Promise.resolve(); private running=new Set<string>(); private ready=false; private closed=false;
 private file:string;private perform:(id:string,condition:Condition,steps:Step[])=>Promise<string>;private notify:(n:Notice)=>void;
 constructor(file:string,perform:(id:string,condition:Condition,steps:Step[])=>Promise<string>,notify:(n:Notice)=>void){this.file=file;this.perform=perform;this.notify=notify;}
 async init(){
  const saved=await readJson<Store>(this.file,{version:1,servers:{}});
  if(saved?.version!==1||!saved.servers||typeof saved.servers!=='object'||Array.isArray(saved.servers)||Object.keys(saved.servers).length>1000)throw Error('Invalid operations settings. Existing data preserved.');
  const next:Store={version:1,servers:Object.create(null)};
  for(const [id,s] of Object.entries(saved.servers)){
   if(!validId(id)||!s||!Array.isArray(s.rules)||s.rules.length>100||!Array.isArray(s.history)||!Array.isArray(s.points)||!Array.isArray(s.runs)||typeof s.notifications!=='boolean')throw Error('Invalid operations scope.');
   const rules=s.rules.map(r=>{if(!validId(r.id)||r.last!==null&&!validTime(r.last))throw Error('Invalid rule record.');return {...validateRule(r),id:r.id,last:r.last};});
   if(new Set(rules.map(r=>r.id)).size!==rules.length)throw Error('Duplicate rule ID.');
   const thresholds=validateThresholds(s.thresholds);
   const history=s.history.filter(e=>e&&validId(e.id)&&validTime(e.at)&&typeof e.kind==='string'&&typeof e.title==='string'&&typeof e.result==='string'&&['running','completed','failed','skipped','info'].includes(e.status)).slice(-500).map(e=>({...e,title:clean(e.title),result:e.status==='running'?'Interrupted by application exit. Not replayed.':clean(e.result),status:e.status==='running'?'failed' as const:e.status}));
   const points=s.points.filter(p=>p&&validTime(p.at)&&['running','starting','stopped','error'].includes(p.state)&&['players',...metrics].every(k=>metricNumber(p[k as keyof Point]))).slice(-1440);
   const alarms:Scope['alarms']={};for(const m of metrics){const a=s.alarms?.[m];if(a&&typeof a.active==='boolean'&&validTime(a.last))alarms[m]={active:a.active,count:0,last:a.last};}
   next.servers[id]={...scope(),rules,thresholds,history,points,alarms,notifications:s.notifications,runs:s.runs.filter(validTime).slice(-10)};
  }
  if(Object.keys(next.servers).length)await atomicJson(this.file,next);
  this.state=next;this.ready=true;
 }
 close(){this.closed=true;}
 private transaction<T>(fn:(s:Store)=>T):Promise<T>{
  const p=this.queue.then(async()=>{if(!this.ready||this.closed)throw Error('Operations unavailable.');const copy=structuredClone(this.state);const result=fn(copy);await atomicJson(this.file,copy);this.state=copy;return result;});
  this.queue=p.catch(()=>{});return p;
 }
 private get(s:Store,id:string):Scope{if(!validId(id))throw Error('Invalid server scope.');if(!Object.hasOwn(s.servers,id)){if(Object.keys(s.servers).length>=1000)throw Error('Operations storage limit.');s.servers[id]=scope();}return s.servers[id];}
 private entry(s:Scope,kind:EventKind,title:string,status:Entry['status'],result:string,ruleId?:string,at=Date.now()){
  const e:Entry={id:randomUUID(),at,kind,title:clean(title),status,result:clean(result),ruleId};s.history.push(e);if(s.history.length>500)s.history.splice(0,s.history.length-500);return e;
 }
 view(id:string,readOnly=false):View{
  if(!this.ready)throw Error('Operations unavailable. Existing data preserved.');if(!validId(id))throw Error('Invalid server scope.');const s=Object.hasOwn(this.state.servers,id)?this.state.servers[id]:scope();
  // Read-only monitoring delegates do not receive command text or automation rule names/results.
  const history=readOnly?s.history.filter(e=>!e.ruleId&&['crashed','recovery','alert','health-down','health-restored'].includes(e.kind)).map(e=>({...e,result:'',ruleId:undefined})):s.history;
  return structuredClone({rules:readOnly?[]:s.rules,thresholds:s.thresholds,history:[...history].reverse(),points:s.points,summary:summarize(s.points,s.history),active:metrics.filter(m=>s.alarms[m]?.active),busy:this.running.has(id),notifications:s.notifications});
 }
 async change(id:string,c:Change){
  if(!c||typeof c!=='object')throw Error('Invalid operations action.');
  if(c.op==='run-rule'){await this.run(id,c.id,'manual',Date.now(),true);return this.view(id);}
  await this.transaction(db=>{const s=this.get(db,id);if(c.op==='save-rule'){
   const draft=validateRule(c.draft);const old=c.id?s.rules.find(r=>r.id===c.id):undefined;if(c.id&&!old)throw Error('Rule not found.');if(old&&this.running.has(id))throw Error('Wait for the current rule to finish.');if(!old&&s.rules.length>=100)throw Error('Too many rules.');
   const rule={...draft,id:old?.id??randomUUID(),last:old?.last??null};if(old)s.rules[s.rules.indexOf(old)]=rule;else s.rules.push(rule);this.entry(s,'configuration','Rule saved','info',rule.name);
  }else if(c.op==='delete-rule'){if(this.running.has(id))throw Error('Wait for the current rule to finish.');const index=s.rules.findIndex(r=>r.id===c.id);if(index<0)throw Error('Rule not found.');s.rules.splice(index,1);this.entry(s,'configuration','Rule deleted','info','Rule removed.');}
  else if(c.op==='thresholds'){if(typeof c.notifications!=='boolean')throw Error('Invalid notification setting.');s.thresholds=validateThresholds(c.thresholds);s.notifications=c.notifications;s.alarms={};this.entry(s,'configuration','Thresholds saved','info','Alert settings updated.');}
  else if(c.op==='clear-history'){if(this.running.has(id))throw Error('Wait for current rules to finish.');s.history=[];this.entry(s,'configuration','History cleared','info','History cleared by owner.');}
  else throw Error('Invalid operations action.');});return this.view(id);
 }
 async record(id:string,kind:EventKind,title:string,result='',status:Entry['status']='info'){
  if(!this.ready||this.closed)return;await this.transaction(db=>{this.entry(this.get(db,id),kind,title,status,result);});
 }
 async event(id:string,kind:Trigger,metric?:Metric,now=Date.now()){
  if(!this.ready||this.closed)return;
  if(!validId(id))throw Error('Invalid server scope.');
  if(['player-joined','player-left','threshold'].includes(kind)&&!this.state.servers[id]?.rules.some(r=>r.enabled&&r.trigger===kind&&(!r.metric||r.metric===metric)))return;
  // Never run rules recursively in response to their own side effects.
  if(this.running.has(id)){if(kind==='crashed')await this.record(id,kind,'Unexpected server exit');return;}
  const ids=await this.transaction(db=>{const s=this.get(db,id);if(['started','stopped','crashed','backup-complete','health-down','health-restored'].includes(kind))this.entry(s,kind,kind.replaceAll('-',' '),'info','',undefined,now);return s.rules.filter(r=>r.enabled&&r.trigger===kind&&(!r.metric||r.metric===metric)).map(r=>r.id);});
  for(const ruleId of ids){if(this.closed||this.running.has(id))break;await this.run(id,ruleId,kind,now,false);}
 }
 private async run(id:string,ruleId:string,kind:EventKind,now:number,manual:boolean){
  if(this.running.has(id)){if(manual)throw Error('Automation already running on this server.');return;}
  this.running.add(id);let entry:Entry|undefined;
  try{
   const rule=await this.transaction(db=>{const s=this.get(db,id),r=s.rules.find(r=>r.id===ruleId);if(!r){if(manual)throw Error('Rule not found.');return null;}
    if(!manual&&(!r.enabled||r.last!==null&&now-r.last<r.cooldown*1000))return null;
    s.runs=s.runs.filter(t=>t<=now&&now-t<600000);if(s.runs.length>=5){if(manual)throw Error('Automation limit: five chains per ten minutes.');return null;}
    r.last=now;s.runs.push(now);entry=this.entry(s,kind,r.name,'running','Actions in progress.',r.id,now);return structuredClone(r);});
   if(!rule||!entry)return;
   let result='',status:Entry['status']='completed';try{result=await this.perform(id,rule.condition,rule.steps);if(result.startsWith('Skipped'))status='skipped';}catch(e){status='failed';result=e instanceof Error?e.message:'Action failed.';}
   const recordId=entry.id;await this.transaction(db=>{const s=this.get(db,id);const row=s.history.find(e=>e.id===recordId);if(row){row.status=status;row.result=clean(result);}});
   this.notify({serverId:id,category:'automation',message:'Rule '+rule.name+' · '+status});
  }finally{this.running.delete(id);}
 }
 async observe(samples:{id:string;point:Point}[]){
  if(!this.ready||this.closed||!samples.length)return;
  const pending=await this.transaction(db=>{const events:{id:string;kind:Trigger;metric:Metric;message:string;notify:boolean;at:number}[]=[];
   for(const {id,point:p} of samples){const s=this.get(db,id);if(!validTime(p.at)||!['running','starting','stopped','error'].includes(p.state)||!['players',...metrics].every(k=>metricNumber(p[k as keyof Point]))||s.points.length&&s.points.at(-1)!.at>=p.at)continue;s.points.push(p);s.points=s.points.filter(x=>x.at>=p.at-day).slice(-1440);
    for(const t of s.thresholds){if(!t.enabled)continue;const alarm=s.alarms[t.metric]??{count:0,active:false,last:0};const bad=breached(t,p);if(bad===null){alarm.count=0;s.alarms[t.metric]=alarm;continue;}
     if(bad){alarm.count++;if(!alarm.active&&alarm.count>=t.consecutive){alarm.active=true;alarm.last=p.at;const message=t.metric+' threshold reached ('+p[t.metric]+')';this.entry(s,'alert',message,'info','Threshold '+t.limit,undefined,p.at);events.push({id,kind:t.metric==='health'?'health-down':'threshold',metric:t.metric,message,notify:s.notifications,at:p.at});}}
     else{alarm.count=0;if(alarm.active){alarm.active=false;const message=t.metric+' recovered';this.entry(s,'alert',message,'info','',undefined,p.at);events.push({id,kind:t.metric==='health'?'health-restored':'threshold',metric:t.metric,message,notify:s.notifications,at:p.at});}}
     s.alarms[t.metric]=alarm;
    }
   }return events;});
  for(const e of pending){if(e.notify)this.notify({serverId:e.id,category:'alert',message:e.message});if(e.kind!=='threshold'||!e.message.endsWith(' recovered'))await this.event(e.id,e.kind,e.metric,e.at);}
 }
}
