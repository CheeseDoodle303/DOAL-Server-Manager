import {useState,useEffect} from 'react'
import type {DesktopState} from './desktop'
export default function DesktopSettings(){
 const [data,setData]=useState<DesktopState>()
 const [error,report]=useState('')
 const [busy,lock]=useState(false)
 async function run(action:Parameters<Window['doal']['desktop']>[0],next=data){
   lock(true);report('')
   try{setData(await window.doal.desktop(action,next))}catch(e){report(String(e))}finally{lock(false)}
 }
 useEffect(()=>{void run('get')},[])
 useEffect(()=>{
   if(!data?.feed||!['Checking for updates','Downloading update'].includes(data.update))return
   const timer=setTimeout(()=>void run('get'),2500)
   return ()=>clearTimeout(timer)
 },[data])
 return <section className="panel companion">
  <h3>DOAL Server Management {data?.version}</h3>
  {!data && !error && <p role="status">Loading application settings...</p>}
  {error && !data && <button disabled={busy} onClick={()=>run('get')}>Retry</button>}
  {error&&<div role="alert">{error}</div>}
  {data&&<>
   {([['tray','Close to system tray'],['native','Windows desktop notifications'],['startup','Launch at Windows sign-in'],['updates','Check for updates on launch']] as const).map(([key,label])=>
    (key!=='startup'||data.packaged)&&(key!=='updates'||data.feed)&&<label key={key}>
    <input type="checkbox" checked={data[key]} disabled={busy} onChange={e=>run('save',{...data,[key]:e.target.checked})}/> {label}</label>)}
   <div className="companion-row">
    <button onClick={()=>run('folder')} disabled={busy}>Application data</button>
    <button onClick={()=>run('logs')} disabled={busy}>Diagnostic logs</button>
    {data.feed&&<button disabled={busy||['Checking for updates','Downloading update'].includes(data.update)} onClick={()=>data.ready?window.confirm('Restart DOAL and install the update?')&&run('apply'):run('check')}>{data.ready?'Install and restart':'Check for updates'}</button>}
   </div>
   {!data.feed && <p>{data.packaged ? 'This installation has no automatic update feed.' : 'Automatic updates are available in configured Windows installations.'}</p>}
   {data.update&&<p role="status">{data.update}</p>}
  </>}
 </section>
}
