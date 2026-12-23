import {useEffect,useState} from 'react'
import type {Job,Change,Action,Condition,Step} from './scheduler'
import OperationsPanel,{StepEditor} from './OperationsPanel'
import type {RelayState} from './discord'

function Discord({id}:{id:string}){
 const [form,setForm]=useState<RelayState>()
 const [token,setToken]=useState('')
 const [busy,lock]=useState(false)
 const [note,report]=useState('')
 async function apply(action:'save'|'get'|'disconnect'|'status'){
   if(action==='disconnect'&&!window.confirm('Disconnect Discord and remove this saved credential?'))return
   lock(true);report('')
   try{
     const result=await window.doal.relay(id,action,form,action==='save'?token:'')
     setForm(result);setToken('');report(action==='status'?'Status posted.':result.health)
   }catch(e){report(String(e))}
   finally{lock(false)}
 }
 useEffect(()=>{void apply('get')},[id])
 return <details className="console-options">
  <summary>Discord relay · {form?.configured?'Configured':'Off'}</summary>
  <p role="status">{note}</p>
  {form&&<fieldset disabled={busy} className="automation-fields">
    <p>Invite your own bot to a Discord text channel with View Channel, Send Messages and Embed Links. For inbound chat, also grant Read Message History and enable Message Content Intent. Copy channel, server and user IDs with Discord Developer Mode.</p>
    <label>Bot token <input autoComplete="off" type="password" placeholder={form.configured?'Leave blank to keep saved token':'Stored using OS encryption'} value={token} onChange={e=>setToken(e.target.value)}/></label>
    <div className="companion-row">
      <label>Server ID <input value={form.guild} onChange={e=>setForm({...form,guild:e.target.value.trim()})}/></label>
      <label>Channel ID <input value={form.channel} onChange={e=>setForm({...form,channel:e.target.value.trim()})}/></label>
    </div>
    <div className="companion-row">
      {([['players','Joins and leaves'],['lifecycle','Server status'],['backups','Backups'],['chat','Forward Minecraft chat'],['inbound','Allow inbound messages']] as const).map(([key,label])=><label key={key}><input type="checkbox" checked={form[key]} onChange={e=>setForm({...form,[key]:e.target.checked})}/> {label}</label>)}
    </div>
    {form.inbound&&<label>Allowed user IDs for !say and !status <input placeholder="Comma separated" value={form.members} onChange={e=>setForm({...form,members:e.target.value})}/></label>}
    <p>Saving enables selected relays immediately. Tell players before forwarding chat. Only allowlisted users can post through !say or request !status.</p>
    <div className="companion-row">
     <button onClick={()=>apply('save')}>Verify and save</button>
     {form.configured&&<><button onClick={()=>apply('status')}>Post server status</button><button onClick={()=>apply('get')}>Reload saved settings</button><button onClick={()=>apply('disconnect')}>Disconnect</button></>}
    </div>
  </fieldset>}
 </details>
}

export default function Automation({id,owner=true,monitorAllowed=true}:{id:string;owner?:boolean;monitorAllowed?:boolean}){
 return <>{(owner||monitorAllowed)?<OperationsPanel id={id} owner={owner}/>:<p>Server monitoring permission required.</p>}{owner&&<Schedules id={id}/>}</>
}
function Schedules({id}:{id:string}){
 const [jobs,setJobs]=useState<Job[]>([])
 const [action,choose]=useState<Action>('backup')
 const [condition,setCondition]=useState<Condition>('always')
 const [time,setTime]=useState('')
 const [repeat,period]=useState(0)
 const [custom,setCustom]=useState(60)
 const [arg,argue]=useState('')
 const [extra,setExtra]=useState<Step[]>([])
 const [edit,setEdit]=useState<string>()
 const [note,report]=useState('')
 const [busy,lock]=useState(false)
 const [revision,reload]=useState(0)
 useEffect(()=>{
   let active=true
   const load=()=>window.doal.jobs(id).then(rows=>{if(active)setJobs(rows)}).catch(e=>{if(active)report(String(e))})
   void load()
   const off=window.doal.automationEvents(n=>{if(n.category==='automation'&&n.serverId===id)void load()})
   return ()=>{active=false;off()}
 },[id,revision])
 async function change(c:Change){
   lock(true);report('')
   try{setJobs(await window.doal.jobs(id,c));if(c.op==='add'||c.op==='edit'){argue('');setExtra([]);setEdit(undefined);report('Schedule saved.')}}
   catch(e){report(String(e))}finally{lock(false)}
 }
 return <div className="companion">
  <h2>Scheduled tasks</h2>
  <p>DOAL must be open. Times are local. Repeats use fixed intervals. Jobs more than a minute late are skipped. Backups require a stopped server.</p>
  <form className="automation-fields" onSubmit={e=>{e.preventDefault();const draft={action,condition,next:new Date(time).getTime(),minutes:repeat===-1?custom:repeat,argument:arg,steps:extra.length?[{action,argument:arg},...extra]:undefined};void change(edit?{op:'edit',id:edit,draft}:{op:'add',draft})}}>
   <div className="companion-row">
     <select aria-label="Task action" value={action} onChange={e=>{choose(e.target.value as Action);argue('')}}>
      <option value="backup">Backup</option><option value="retention">Archive older backups</option><option value="start">Start</option><option value="stop">Stop</option><option value="restart">Restart</option><option value="announce">Announcement</option><option value="command">Console command</option>
     </select>
     {action==='retention'&&<label>Keep per scope <input type="number" min={1} max={1000} value={arg} onChange={e=>argue(e.target.value)}/></label>}
     <select aria-label="Run condition" value={condition} onChange={e=>setCondition(e.target.value as Condition)}><option value="always">Always</option><option value="running">Only running</option><option value="stopped">Only stopped</option><option value="empty">Only empty (Companion required)</option></select>
     <input aria-label="Run at" type="datetime-local" value={time} onChange={e=>setTime(e.target.value)} required/>
     <select aria-label="Repeat" value={repeat} onChange={e=>period(Number(e.target.value))}>
      <option value="0">Once</option><option value="60">Hourly</option><option value="1440">Daily</option><option value="10080">Weekly</option><option value="-1">Custom</option>
     </select>
     {repeat===-1&&<label>Minutes <input type="number" required min={1} max={525600} value={custom} onChange={e=>setCustom(Number(e.target.value))}/></label>}
   </div>
   {['announce','command'].includes(action)&&<input aria-label="Task text" required maxLength={450} value={arg} placeholder="Stored locally. Never enter passwords or tokens." onChange={e=>argue(e.target.value)}/>}
   <details open={extra.length>0||undefined}><summary>Additional actions (chain)</summary><StepEditor steps={extra} min={0} onChange={steps=>setExtra(steps.slice(0,7))}/><small>Additional actions run after the selected first action. The chain stops at the first error.</small></details>
   <div className="companion-row"><button disabled={busy}>{edit?'Save schedule':'Schedule'}</button>{edit&&<button type="button" onClick={()=>{setEdit(undefined);setExtra([])}}>Cancel edit</button>}<button type="button" onClick={()=>reload(n=>n+1)}>Refresh tasks</button><span role="status">{note}</span></div>
  </form>
  {!jobs.length&&<p>No scheduled tasks.</p>}
  {jobs.map(j=><article className="automation-fields" key={j.id}>
   <strong>{j.steps?.length?j.steps.map(s=>s.action).join(' → '):j.action} {j.argument} · {j.condition??'always'} · {j.running?'Running':j.enabled?'Next '+new Date(j.next).toLocaleString():'Inactive'}{j.minutes?' · Every '+j.minutes+' min':''}</strong>
   {j.last&&<p>{new Date(j.last).toLocaleString()} · {j.result}</p>}
   {!j.running&&<div className="companion-row">
    <button disabled={busy} onClick={()=>{setEdit(j.id);choose(j.action);argue(j.argument);setCondition(j.condition??'always');const at=new Date(Math.max(j.next,Date.now()+60000));setTime(new Date(at.getTime()-at.getTimezoneOffset()*60000).toISOString().slice(0,16));period(j.minutes);if(![0,60,1440,10080].includes(j.minutes)){period(-1);setCustom(j.minutes)}setExtra(j.steps?.slice(1)??[])}}>Edit</button>
    {(j.enabled||j.minutes>0||j.next>Date.now())&&<button disabled={busy} onClick={()=>change({op:j.enabled?'disable':'enable',id:j.id})}>{j.enabled?'Disable':'Enable'}</button>}
    <button disabled={busy} onClick={()=>window.confirm('Run '+j.action+' now and reset the next interval?')&&change({op:'retry',id:j.id})}>Run now</button>
    <button disabled={busy} onClick={()=>window.confirm('Remove this schedule?')&&change({op:'remove',id:j.id})}>Remove</button>
   </div>}
  </article>)}
  <Discord id={id}/>
 </div>
}
