import { useEffect, useState } from 'react';
type Lists = Awaited<ReturnType<Window['doal']['getPlayerAccessLists']>>;
type Action = 'whitelist' | 'unwhitelist' | 'op' | 'deop' | 'ban' | 'unban';
export default function AccessPanel({serverId,running,onUpdated}:{serverId:string;running:boolean;onUpdated:()=>void}) {
 const [data,setData]=useState<Lists>();
 const [name,setName]=useState('');
 const [search,setSearch]=useState('');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState(false);
 const [open,setOpen]=useState(true);
 async function refresh(){try {setData(await window.doal.getPlayerAccessLists(serverId));} catch(e){setError(true);setMessage(String(e));}}
 useEffect(()=>{void refresh(); const timer=setInterval(()=>void refresh(),3000);return ()=>clearInterval(timer);},[serverId,running]);
 async function run(action:Action,player:string){
  player=player.trim(); if(!/^[a-zA-Z0-9_]{1,16}$/.test(player)){setError(true);setMessage('Enter a valid Minecraft username.');return;}
  if(['op','ban','unwhitelist'].includes(action)&&!window.confirm(`${action}: ${player}?`))return;
  setBusy(true);setMessage('');setError(false);
  try {
   const commands:Record<Action,string>={whitelist:'whitelist add',unwhitelist:'whitelist remove',op:'op',deop:'deop',ban:'ban',unban:'pardon'};
   const result=running?await window.doal.sendServerCommand(serverId,`${commands[action]} ${player}`):await window.doal.updatePlayerAccess(serverId,player,action);
   if(!result.ok)throw Error(result.error??'Access update failed.');
   setMessage(running?'Command sent. Check the refreshed list or console for confirmation.':'Access list updated.');await refresh();onUpdated();
  }catch(e){setError(true);setMessage(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 async function toggle(enabled:boolean){
  if(!enabled&&!window.confirm('Disable the whitelist? Players not on the list may be able to join.'))return;
  setBusy(true);setError(false);setMessage('');try{
   const result=running?await window.doal.sendServerCommand(serverId,`whitelist ${enabled?'on':'off'}`):await window.doal.saveServerProperties(serverId,{'white-list':String(enabled)});
   if(!result.ok)throw Error(result.error??'Could not update whitelist.');setMessage(running?'Command sent. Check the console for confirmation.':'Whitelist setting saved.');await refresh();onUpdated();
  }catch(e){setError(true);setMessage(String(e));}finally{setBusy(false);}
 }
 const groups:{title:string;entries:Lists['whitelist'];remove:Action}[]=[{title:'Whitelist',entries:data?.whitelist??[],remove:'unwhitelist'},{title:'Operators',entries:data?.operators??[],remove:'deop'},{title:'Bans',entries:data?.bans??[],remove:'unban'}];
 return <section className="feature-panel-card" style={{padding:16,marginBottom:16,border:'1px solid var(--border)',borderRadius:8}}>
 <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}><h3>Access management</h3><button className="secondary-button" onClick={()=>setOpen(!open)}>{open?'Collapse':'Expand'}</button></div>
 {open&&<><p className="player-section-description">Manage access without a Companion plugin. {running?'Commands are sent to the running server.':'Offline additions require a cached player UUID; start the server to add new usernames.'}</p>
 <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginBottom:12}}><span>Whitelist: {data?data.whitelistEnabled?'Enabled':'Disabled':'Unknown'}</span><button className="secondary-button" disabled={busy||!data} onClick={()=>void toggle(!data?.whitelistEnabled)}>{data?.whitelistEnabled?'Disable':'Enable'}</button><button className="secondary-button" disabled={busy} onClick={()=>void refresh()}>Refresh</button></div>
 <input className="player-search" aria-label="Minecraft username" placeholder="Minecraft username" value={name} maxLength={16} onChange={e=>setName(e.target.value)} />
 <div className="player-action-grid" style={{margin:'8px 0 16px'}}><button className="secondary-button" disabled={busy||!name.trim()} onClick={()=>void run('whitelist',name)}>Add to whitelist</button><button className="secondary-button" disabled={busy||!name.trim()} onClick={()=>void run('op',name)}>Grant OP</button><button className="secondary-button" disabled={busy||!name.trim()} onClick={()=>void run('ban',name)}>Ban player</button></div>
 <input className="player-search" aria-label="Search access lists" placeholder="Search access lists..." value={search} onChange={e=>setSearch(e.target.value)}/>
 {data?groups.map(g=><div className="player-list-section" key={g.title}><h4>{g.title} ({g.entries.length})</h4>{g.entries.filter(p=>p.name.toLowerCase().includes(search.toLowerCase())).map(p=><div className="player-list-row" key={p.uuid||p.name}><div>{p.name}{p.reason&&<div className="player-section-description">{p.reason} {p.expires&&` / ${p.expires}`}</div>}</div><button className="secondary-button" disabled={busy} onClick={()=>void run(g.remove,p.name)}>Remove</button></div>)}</div>):<p>Access lists unavailable or loading.</p>}
 {message&&<p role="status" style={{color:error?'#f87171':undefined}}>{message}</p>}</>}
 </section>;
}
