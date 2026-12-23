import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {hasAccess} from './accountTypes';
import {useDialog} from './useDialog';
import OperationsPanel from './OperationsPanel';
import type {View as OperationsView} from './operations';
import type {ClientState,HostState} from './remoteTypes';
import type {TransferKind} from './remoteTransfers';
import type {TransferProgress} from './remoteTransferClient';
import './remote.css';

type Server={id:string;name:string};
type Runtime={serverId:string;state:string;uptimeSeconds:number;onlineNames?:string[];error?:string};
type ConsoleEntry={seq:number;stream:string;text:string;timestamp:number};
type Player={name:string;uuid?:string;health?:number;food?:number;world?:string;inventory?:{slot:number;item:string;amount:number;revision?:string}[];inventoryWritable?:boolean;enderWritable?:boolean;lastSeen?:number};
type World={name:string;active:boolean;sizeBytes?:number;metadata?:unknown};
type Backup={name:string;displayName?:string;createdAt:number;totalBytes?:number;compressedBytes?:number};
type FileEntry={name:string;path:string;type:'directory'|'file';size:number};
type Companion={connected:boolean;pluginVersion?:string;players?:Player[];playersOnline?:number;tps?:number;mspt?:number};
type Tab='Console'|'Players'|'Worlds'|'Backups'|'Files'|'Companion'|'Software'|'Monitoring';
const initial:ClientState={connected:false};
const tabs:Tab[]=['Console','Players','Worlds','Backups','Files','Companion','Software','Monitoring'];
const msg=(error:unknown)=>String(error instanceof Error?error.message:error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
const bytes=(size?:number)=>size===undefined?'':size>=1024*1024?`${(size/1024/1024).toFixed(1)} MiB`:`${Math.ceil(size/1024)} KiB`;
const fmt=(time:number)=>new Date(time).toLocaleString();
const host=(action:string,data?:unknown)=>window.doal.remoteHost(action,data);
const client=async<T,>(action:string,data?:unknown)=>await window.doal.remoteClient(action,data) as T;
const call=async<T,>(channel:string,args:unknown[])=>{const result=await client<T>('call',{channel,args});if(result&&typeof result==='object'&&'ok' in result&&result.ok===false)throw Error(String('error' in result?result.error:'Operation failed.'));return result;};
function Button({children,onClick,disabled=false,primary=false}: {children:ReactNode;onClick:()=>void;disabled?:boolean;primary?:boolean}){return <button type="button" className={primary?'primary-button':'secondary-button'} disabled={disabled} onClick={onClick}>{children}</button>;}
function Json({value}:{value:unknown}){return value===undefined||value===null?null:<pre className="remote-json">{JSON.stringify(value,null,2)}</pre>;}
function Field({label,children}:{label:string;children:ReactNode}){return <label className="remote-field"><span>{label}</span>{children}</label>;}
type SoftwareReport = {
 software?: Awaited<ReturnType<Window['doal']['getInstalledServerJars']>>;
 updates?: Awaited<ReturnType<Window['doal']['repositoryUpdates']>>;
};
function RemoteSoftware({data}:{data:SoftwareReport|null}){
 if(!data)return <p role="status">Reading installed software...</p>;
 return <>
  {data.software&&<section>
   <h4>Server JARs</h4>
   {!data.software.jars.length&&<p>No server JARs found.</p>}
   {data.software.jars.map(jar=><div className="remote-row" key={jar.fileName}>
    <div><strong>{jar.fileName}</strong> {jar.active&&<span className="server-status">Active</span>}</div>
    <span className="remote-subtle">{bytes(jar.sizeBytes)}</span>
   </div>)}
  </section>}
  {data.updates&&<section>
   <h4>Repository updates</h4>
   {!data.updates.updates?.length&&<p>No updates found for checked files.</p>}
   {data.updates.updates?.map(u=><div key={u.fileName} className="remote-row">
    <strong>{u.fileName}</strong><span>{u.release.fileName}</span>
   </div>)}
   {!!data.updates.skipped?.length&&<details><summary>Unchecked files ({data.updates.skipped.length})</summary>
    <ul>{data.updates.skipped.map(file=><li key={file}>{file}</li>)}</ul>
   </details>}
  </section>}
  <details><summary>Technical details</summary><Json value={data}/></details>
 </>;
}
function HostPanel(){
 const [state,setState]=useState<HostState|null>(null),[address,setAddress]=useState(''),[port,setPort]=useState('38443'),[name,setName]=useState(''),[bundle,setBundle]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const mounted=useRef(true);
 const [auto,setAuto]=useState(true),[relayEnabled,setRelayEnabled]=useState(false),[relayHost,setRelayHost]=useState(''),[relayPort,setRelayPort]=useState('443'),[prefsLoaded,setPrefsLoaded]=useState(false);
 useEffect(()=>{if(state&&!prefsLoaded){setAuto(state.configuredAddress||state.running?state.auto!==false:true);setRelayEnabled(!!state.relay);setRelayHost(state.relay?.host??'');setRelayPort(String(state.relay?.port??443));setPrefsLoaded(true);}},[state,prefsLoaded]);
 useEffect(()=>{
  mounted.current=true;
  let closed=false,polling=false;
  const refresh=async()=>{
   if(document.hidden||polling||closed)return;
   polling=true;
   try{
    const s=await host('state');
    if(closed)return;
    setState(s);setAddress(old=>old&&s.addresses.includes(old)?old:s.address??(s.configuredAddress&&s.addresses.includes(s.configuredAddress)?s.configuredAddress:undefined)??s.addresses.find(a=>a!=='127.0.0.1')??'127.0.0.1');setPort(old=>old==='38443'&&s.configuredPort?String(s.configuredPort):old);
   }catch(e){if(!closed)setError(msg(e));}
   finally{polling=false;}
  };
  void refresh();
  document.addEventListener('visibilitychange',refresh);
  const timer=setInterval(refresh,5000);
  return()=>{closed=true;mounted.current=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 async function action(op:string,data?:unknown){setBusy(true);setError('');try{const s=await host(op,data);setState(s);if(op==='pair')setBundle(s.pair??'');if(op==='stop'){setBundle('');setAuto(false);}if(op==='start'||op==='configure')setAuto(s.auto!==false);}catch(e){setError(msg(e));}finally{setBusy(false);}}
 return <div className="remote-section">
  <h2>Host this DOAL installation</h2><p>Enable hosting once. When DOAL opens, the host starts automatically if enabled. Authorized friends can reconnect and start their assigned servers without your approval. Internet access requires a deployed relay service.</p>
  {(error||state?.startupError)&&<div role="alert" className="error-message">{error||state?.startupError}</div>}
  <div className="remote-card"><div className="remote-heading"><strong>{state?.running?'Host listening':'Host stopped'}</strong><span className="remote-subtle">{state?.running?`${state.address}:${state.port}`:'No incoming remote connections'}</span></div>
   {!state?.running?<><div className="remote-fields"><Field label="Private network interface"><select value={address} onChange={e=>setAddress(e.target.value)}>{state?.addresses.map(a=><option key={a}>{a}</option>)}</select></Field><Field label="Port"><input type="number" min="1024" max="65535" value={port} onChange={e=>setPort(e.target.value)} /></Field></div><Button primary disabled={busy||!state||!address} onClick={()=>void action('start',{address,port:Number(port),auto})}>Start host</Button></>:<><p className="remote-fingerprint">TLS certificate: {state.fingerprint}</p><Button disabled={busy} onClick={()=>{if(window.confirm('Stop remote hosting and revoke all remote devices?'))void action('stop');}}>Stop host</Button></>}
  </div>
  <div className="remote-card"><h3>Automatic connectivity</h3><label><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/> Start host automatically when DOAL opens</label><p>Keep DOAL running. To keep it available when the window closes, enable Close to system tray in local desktop settings. Windows startup is also available there in packaged builds.</p><label><input type="checkbox" checked={relayEnabled} onChange={e=>setRelayEnabled(e.target.checked)}/> Connect over the internet through a DOAL relay</label>{relayEnabled&&<><div className="remote-fields"><Field label="Relay DNS name"><input value={relayHost} onChange={e=>setRelayHost(e.target.value.trim())} placeholder="relay.example.org"/></Field><Field label="Relay TLS port"><input type="number" min="1" max="65535" value={relayPort} onChange={e=>setRelayPort(e.target.value)}/></Field></div><p>Deploy the supplied relay service with a trusted TLS certificate. No port forwarding is needed on the Minecraft host.</p></>}<Button primary disabled={busy||!prefsLoaded||(relayEnabled&&!relayHost)} onClick={()=>{const changed=state?.relay&&(state.relay.host!==relayHost||state.relay.port!==Number(relayPort)||!relayEnabled);if(changed&&!window.confirm('Changing the relay can require enrolled clients to pair again. Continue?'))return;void action('configure',{auto,relayEnabled,relayHost,relayPort:Number(relayPort),address,port:Number(port)});}}>Save connectivity settings</Button>{state?.relay&&<><Field label="Relay route ID (allowlist on relay service)"><input readOnly value={state.relay.route} onFocus={e=>e.currentTarget.select()}/></Field><Button onClick={()=>void navigator.clipboard.writeText(state.relay!.route).catch(e=>setError(msg(e)))}>Copy route ID</Button><p role="status">{state.relayStatus?.ready?'Relay online and ready for clients':state.running?'Relay connecting / unavailable':'Start host to connect to relay'}{state.relayStatus?.error?`: ${state.relayStatus.error}`:''}</p></>}</div>
  {state?.running&&<><div className="remote-card"><h3>Enroll a device</h3><p>Enter an existing active DOAL username. The person on the client computer must also know that account’s password. Generating a new bundle invalidates the previous one. For internet clients, configure the relay before creating the bundle. Enrolled devices reconnect automatically for up to 180 days.</p><Field label="Account username"><input value={name} maxLength={80} onChange={e=>setName(e.target.value)} /></Field><Button primary disabled={busy||!name.trim()} onClick={()=>void action('pair',{name})}>Generate pairing bundle</Button>{bundle&&<><Field label="One-time bundle (expires in 5 minutes)"><textarea rows={3} readOnly value={bundle} onFocus={e=>e.currentTarget.select()} /></Field><Button onClick={()=>void navigator.clipboard.writeText(bundle).catch(e=>setError(msg(e)))}>Copy bundle</Button><p>Share privately with the intended device owner. Compare the TLS fingerprint out of band. Never post the bundle publicly.</p></>}</div>
  <div className="remote-card"><h3>Enrolled devices</h3>{state.devices.length===0&&<p>No active devices.</p>}{state.devices.map(d=><div className="remote-row" key={d.id}><div><strong>{d.name}</strong><div className="remote-subtle">{d.account} · Last seen {fmt(d.lastSeen)} · Expires {fmt(d.expiresAt)}</div></div><Button disabled={busy} onClick={()=>void action('revoke',{id:d.id})}>Revoke</Button></div>)}</div></>}
  <div className="remote-card"><h3>Connection diagnostics</h3><p>127.0.0.1 is local-only. Select your private network or VPN interface for a second device. If pairing fails, confirm the address, firewall policy, and certificate fingerprint. For friends outside the network, enable the deployed relay above.</p><p>Remembered device authorization lasts up to 180 days and can be revoked immediately. The saved host certificate lasts up to 365 days. Normal app restarts preserve enrollment; Stop host explicitly revokes all devices.</p></div>
 </div>;
}
export default function RemotePanel({owner,onClose}:{owner:boolean;onClose:()=>void}){
 const dialog=useDialog();
 const [mode,setMode]=useState<'client'|'host'>(owner?'host':'client');
 useEffect(()=>{let active=true;void client<ClientState>('state').then(s=>{if(active&&s.remembered)setMode('client');}).catch(()=>{});return()=>{active=false;};},[]);
 return <dialog ref={dialog} className="remote-overlay" onCancel={event=>{event.preventDefault();onClose()}} aria-label="Remote management"><div className="remote-shell"><header className="remote-top"><div><h1>Remote management</h1><p>Separate from your local workspace</p></div><Button onClick={onClose}>Close</Button></header><nav className="remote-nav"><Button primary={mode==='client'} onClick={()=>setMode('client')}>Connect to host</Button>{owner&&<Button primary={mode==='host'} onClick={()=>setMode('host')}>Host settings</Button>}</nav>{mode==='host'&&owner?<HostPanel/>:<ClientPanel/>}</div></dialog>;
}
function ClientPanel(){
 const [state,setState]=useState<ClientState>(initial),[bundle,setBundle]=useState(''),[name,setName]=useState(''),[password,setPassword]=useState(''),[device,setDevice]=useState('DOAL Desktop');
 const [servers,setServers]=useState<Server[]>([]),[statuses,setStatuses]=useState<Runtime[]>([]),[selected,setSelected]=useState(''),[tab,setTab]=useState<Tab>('Console');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[progress,setProgress]=useState<TransferProgress|null>(null);
 const [log,setLog]=useState<ConsoleEntry[]>([]),[command,setCommand]=useState(''),[players,setPlayers]=useState<Player[]>([]),[query,setQuery]=useState(''),[player,setPlayer]=useState(''),[reason,setReason]=useState(''),[playerDetails,setPlayerDetails]=useState<unknown>(null),[banMinutes,setBanMinutes]=useState('60');
 const [worlds,setWorlds]=useState<World[]>([]),[world,setWorld]=useState(''),[newWorld,setNewWorld]=useState(''),[seed,setSeed]=useState(''),[backups,setBackups]=useState<Backup[]>([]),[backup,setBackup]=useState(''),[backupName,setBackupName]=useState(''),[keep,setKeep]=useState('5');
 const [folder,setFolder]=useState(''),[files,setFiles]=useState<FileEntry[]>([]),[file,setFile]=useState<FileEntry|null>(null),[target,setTarget]=useState(''),[original,setOriginal]=useState<string|null>(null),[content,setContent]=useState('');
 const [live,setLive]=useState<Companion|null>(null),[liveName,setLiveName]=useState(''),[slot,setSlot]=useState('0'),[destination,setDestination]=useState('1'),[item,setItem]=useState('stone'),[amount,setAmount]=useState('1'),[other,setOther]=useState(''),[gameMode,setGameMode]=useState('survival'),[frame,setFrame]=useState<{url:string;left:number}>(),[software,setSoftware]=useState<SoftwareReport|null>(null);
 const working=useRef(false),mounted=useRef(true),cursor=useRef(0),selection=useRef('');
 const lastAccess=useRef('');
 const account=state.account;
 const allowed=(permission:string,id=selected)=>!!account&&hasAccess(account,id,permission);
 const owner=account?.role==='owner';
 const tabAllowed=(t:Tab,id=selected)=>t==='Console'?allowed('view',id):t==='Players'||t==='Companion'?allowed('players',id):t==='Worlds'?allowed('worlds',id)||allowed('world-import',id)||allowed('world-export',id)||allowed('world-duplicate',id)||allowed('world-rename',id):t==='Backups'?allowed('backups',id)||allowed('restore',id)||allowed('backup-retain',id):t==='Files'?!!owner:t==='Software'?allowed('software-read',id)||allowed('repository-read',id):t==='Monitoring'?allowed('monitor-read',id):false;
 const runtime=statuses.find(s=>s.serverId===selected);
 const run=async(task:()=>Promise<unknown>,label?:string)=>{if(working.current)return;working.current=true;setBusy(true);setError('');setNotice('');try{await task();if(label&&mounted.current)setNotice(label);}catch(e){if(mounted.current){setError(msg(e));const s=await client<ClientState>('state').catch(()=>initial);setState(s);if(!s.connected){setServers([]);setStatuses([]);clearServer();}}}finally{working.current=false;if(mounted.current)setBusy(false);}};
 function clearServer(){setSelected('');selection.current='';setLog([]);cursor.current=0;setPlayers([]);setWorlds([]);setBackups([]);setFiles([]);setFile(null);setLive(null);setFrame(undefined);setSoftware(null);setPlayerDetails(null);setOriginal(null);setContent('');}
 function choose(id:string){if(working.current)return;clearServer();setSelected(id);selection.current=id;setTab('Console');setFolder('');setTarget('');setWorld('');setBackup('');setPlayer('');setLiveName('');}
 async function sync(){
  const next=await client<ClientState>('refresh');
  if(!mounted.current)return;
  const access=JSON.stringify(next.account);
  if(lastAccess.current&&lastAccess.current!==access){
   clearServer();
   setTab('Console');
  }
  lastAccess.current=access;
  setState(previous=>JSON.stringify(previous)===JSON.stringify(next)?previous:next);
  const list=await call<Server[]>('servers:get',[]);
  const stats=await call<Runtime[]>('servers:statuses',[]);
  if(!mounted.current)return;
  setServers(list);
  setStatuses(stats);
  if(selection.current&&!list.some(server=>server.id===selection.current))clearServer();
  if(!selection.current&&list.length===1){
   setSelected(list[0].id);
   selection.current=list[0].id;
  }
  return next.account;
 }
 async function readConsole(id:string){if(!allowed('console-read',id))return;const data=await call<{entries:ConsoleEntry[];cursor:number;reset:boolean}>('remote:console',[id,cursor.current]);if(selection.current!==id||!mounted.current)return;cursor.current=data.cursor;if(!data.reset&&!data.entries.length)return;setLog(old=>[...(data.reset?[]:old),...data.entries].slice(-400));}
 async function loadTab(id=selected,t=tab){if(!id)return;
  if(t==='Console')await readConsole(id);
  if(t==='Players'){const data=await call<{players:Player[]}>('players:search',[id,query]);if(selection.current===id)setPlayers(data.players);}
  if(t==='Worlds'&&allowed('worlds',id)){const data=await call<{worlds:World[]}>('worlds:details',[id]);if(selection.current===id)setWorlds(data.worlds);}
  if(t==='Backups'&&allowed('backups',id)){const data=await call<Backup[]>('backups:list',[id]);if(selection.current===id)setBackups(data);}
  if(t==='Files'&&owner)await browse(folder,id);
  if(t==='Companion'){const data=await call<Companion>('companion:get-status',[id]);if(selection.current===id)setLive(data);}
  if(t==='Software'){const data:SoftwareReport={};if(allowed('software-read',id))data.software=await call('servers:jars',[id]);if(allowed('repository-read',id))data.updates=await call('repository:updates',[id]);if(selection.current===id)setSoftware(data);}
 }
 useEffect(()=>{mounted.current=true;void client<ClientState>('state').then(s=>{if(mounted.current){setState(s);if(s.account)void run(sync);}}).catch(e=>setError(msg(e)));return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  if(!state.account)return;
  let closed=false;
  const poll=async()=>{
   if(closed||document.hidden||working.current)return;
   working.current=true;
   try{
    const active=await sync();
    if(closed||!active||!mounted.current)return;
    setError('');
    if(!selected||selection.current!==selected)return;
    if(tab==='Console'&&hasAccess(active,selected,'console-read'))await readConsole(selected);
    if(tab==='Companion'&&hasAccess(active,selected,'players')){
     const data=await call<Companion>('companion:get-status',[selected]);
     if(!closed&&selection.current===selected)setLive(data);
    }
   }catch(e){
    if(closed||!mounted.current)return;
    const next=await client<ClientState>('state').catch(()=>initial);
    if(closed||!mounted.current)return;
    setError(msg(e));
    setState(next);
    if(!next.connected){setServers([]);setStatuses([]);clearServer();}
   }finally{working.current=false;}
  };
  const timer=setInterval(()=>void poll(),3000);
  const visible=()=>{if(!document.hidden)void poll();};
  document.addEventListener('visibilitychange',visible);
  return()=>{closed=true;clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
 },[state.account?.id, selected, tab, account?.permissions]);
 useEffect(()=>{if(selected&&state.connected&&!working.current)void run(()=>loadTab());},[selected,tab]);
 useEffect(()=>{
  if(!busy)return;
  let closed=false,polling=false;
  const timer=setInterval(async()=>{
   if(document.hidden||polling||closed)return;
   polling=true;
   try{
    const progress=await client<TransferProgress|null>('transfer-status');
    if(!closed)setProgress(progress);
   }catch{/* The active operation reports transfer errors. */}
   finally{polling=false;}
  },250);
  return()=>{closed=true;clearInterval(timer);setProgress(null);};
 },[busy]);
 async function connect(e:FormEvent){e.preventDefault();await run(async()=>{const s=await client<ClientState>('connect',{bundle,name,password,device});setPassword('');setBundle('');setState(s);await sync();},'Secure connection established.');setPassword('');}
 async function disconnect(){await run(async()=>{setState(await client<ClientState>('disconnect'));setServers([]);setStatuses([]);clearServer();});}
 async function browse(path:string,id=selected){const data=await call<{entries:FileEntry[]}>('files:browse',[id,path]);if(selection.current!==id)return;setFolder(path);setFiles(data.entries);setFile(null);setOriginal(null);setContent('');}
 const act=(channel:string,args:unknown[],label='Operation completed.',reload=true)=>void run(async()=>{await call(channel,[selected,...args]);if(reload){await sync();await loadTab();}},label);
 const transfer=(kind:TransferKind,path:string)=>void run(async()=>{const result=await client<{ok?:boolean;cancelled?:boolean;error?:string}>('transfer',{id:selected,kind,target:path});if(result?.cancelled)return;if(result?.ok===false)throw Error(result.error??'Transfer failed.');setNotice('Transfer completed and verified.');await sync();await loadTab();});
 const destructive=(message:string,action:()=>void)=>{if(window.confirm(message))action();};
 const chooseTab=(next:Tab)=>{if(working.current)return;setTab(next);setError('');setNotice('');};
 useEffect(()=>{if(!frame)return;const clear=()=>setFrame(undefined);const timeout=setTimeout(clear,frame.left);document.addEventListener('visibilitychange',clear);return()=>{clearTimeout(timeout);document.removeEventListener('visibilitychange',clear)};},[frame]);
 const currentPlayer=live?.players?.find(p=>p.name===liveName),stack=currentPlayer?.inventory?.find(s=>s.slot===Number(slot));
 const companionAction=(action:string,payload:Record<string,string>={})=>act('companion:send-command',[action,{player:liveName,...payload}]);
 return <div className="remote-section">
  {state.storageError&&<div role="alert" className="error-message">{state.storageError} <Button onClick={()=>{if(window.confirm('Clear the unreadable saved connection? You will need a new pairing bundle.'))void run(async()=>setState(await client<ClientState>('forget-unreadable')));}}>Clear saved connection</Button></div>}{error&&<div role="alert" className="error-message">{error}</div>}{notice&&<div role="status" className="remote-notice">{notice}</div>}
  {!state.account?<form className="remote-card remote-connect" onSubmit={e=>void connect(e)}><h2>Connect to a trusted host</h2><p>Pair once with an invitation from the owner. Your device authorization is encrypted on this computer; your password is not stored. Future launches reconnect automatically until revoked or expired.</p><Field label="Pairing bundle"><textarea required rows={4} value={bundle} onChange={e=>setBundle(e.target.value.trim())}/></Field><div className="remote-fields"><Field label="DOAL username"><input required value={name} maxLength={80} onChange={e=>setName(e.target.value)} autoComplete="username"/></Field><Field label="Password"><input required type="password" value={password} maxLength={256} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"/></Field></div><Field label="Device name"><input required value={device} maxLength={80} onChange={e=>setDevice(e.target.value)}/></Field><button className="primary-button" disabled={busy}>Pair and sign in</button></form>:<>
   <div className="remote-card"><div className="remote-heading"><div><strong>{state.connected?'Encrypted connection active':'Connection interrupted'}</strong><p className="remote-subtle">{state.account.name} · {state.relay?`Relay ${state.relay.host}:${state.relay.port}`:`${state.address}:${state.port}`}</p></div><div className="remote-actions"><Button disabled={busy} onClick={()=>void run(sync)}>Reconnect / refresh</Button><Button disabled={busy} onClick={()=>void disconnect()}>Forget device / sign out</Button></div></div><div className="remote-fingerprint">{state.fingerprint}</div>{!state.connected&&<p>Automatic read-only refresh will retry. No write is automatically retried. Confirm the host's state before repeating an interrupted action.</p>}</div>
   <div className="remote-workspace"><aside className="remote-server-list"><h3>Accessible servers</h3>{servers.length===0&&<p>No assigned servers.</p>}{servers.map(s=><button key={s.id} className={`remote-server ${s.id===selected?'selected':''}`} disabled={busy} onClick={()=>choose(s.id)}><strong>{s.name}</strong><small>{statuses.find(x=>x.serverId===s.id)?.state??'Unknown'}</small></button>)}</aside>
   <section className="remote-card remote-main">{!selected?<p>Select a server to manage it remotely.</p>:<><div className="remote-heading"><div><h2>{servers.find(s=>s.id===selected)?.name}</h2><span className="remote-subtle">{runtime?.state??'Unknown'} · Uptime {runtime?.uptimeSeconds??0}s</span></div><div className="remote-actions">{allowed('start')&&<Button disabled={busy||!state.connected||runtime?.state==='running'} onClick={()=>act('servers:start',[])}>Start</Button>}{allowed('stop')&&<Button disabled={busy||!state.connected||runtime?.state==='stopped'} onClick={()=>destructive('Stop this server?',()=>act('servers:stop',[]))}>Stop</Button>}{allowed('stop')&&runtime?.state==='running'&&<Button disabled={busy||!state.connected} onClick={()=>destructive('Force stop may lose unsaved world data. Continue?',()=>act('servers:force-stop',[true]))}>Force stop</Button>}{allowed('restart')&&<Button disabled={busy||!state.connected} onClick={()=>destructive('Restart this server?',()=>act('servers:restart',[]))}>Restart</Button>}</div></div>{runtime?.error&&<p role="alert">{runtime.error}</p>}
   <nav className="remote-nav">{tabs.filter(t=>tabAllowed(t)).map(t=><Button key={t} primary={t===tab} disabled={busy} onClick={()=>chooseTab(t)}>{t}</Button>)}<Button disabled={busy||!state.connected} onClick={()=>void run(()=>loadTab())}>Refresh tab</Button></nav>
   {progress&&<div className="remote-transfer"><span>{progress.stage} {progress.total>0?`${Math.round(progress.done/progress.total*100)}%`:''}</span><progress value={progress.total>0?progress.done:undefined} max={progress.total||1}/><Button onClick={()=>void client('transfer-cancel')}>Cancel</Button></div>}
   {tab==='Console'&&<><h3>Console</h3>{allowed('console-read')?<pre className="remote-console" role="log">{log.map(e=><span key={e.seq}>{e.text}</span>)}{!log.length?'No buffered output.':''}</pre>:<p>No console viewing permission.</p>}{allowed('console-write')&&<form className="remote-actions" onSubmit={e=>{e.preventDefault();const value=command;setCommand('');act('servers:command',[value],'Command sent.',false);}}><input value={command} onChange={e=>setCommand(e.target.value)} aria-label="Minecraft command" placeholder="Minecraft command" maxLength={500}/><button className="primary-button" disabled={busy||!state.connected||!command.trim()}>Send</button></form>}</>}
   {tab==='Players'&&tabAllowed(tab)&&<><h3>Player directory</h3><form className="remote-actions" onSubmit={e=>{e.preventDefault();void run(()=>loadTab());}}><input value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search known players" placeholder="Search known players"/><button className="secondary-button" disabled={busy}>Search</button><Button disabled={busy} onClick={()=>void run(async()=>setPlayerDetails(await call('players:analytics',[selected])))}>Statistics</Button><Button disabled={busy} onClick={()=>void run(async()=>setPlayerDetails(await call('players:access-lists',[selected])))}>Access lists</Button></form><div className="remote-items">{[...new Set([...(runtime?.onlineNames??[]),...players.map(p=>p.name)])].map(p=><Button key={p} primary={p===player} disabled={busy} onClick={()=>{setPlayer(p);setPlayerDetails(null);}}>{p}</Button>)}</div><Field label="Minecraft player name"><input value={player} onChange={e=>setPlayer(e.target.value)} maxLength={16}/></Field><Field label="Moderation reason"><input value={reason} onChange={e=>setReason(e.target.value)} maxLength={300}/></Field><div className="remote-actions"><Button disabled={busy||!player} onClick={()=>void run(async()=>setPlayerDetails(await call('players:details',[selected,player])))}>Profile</Button>{allowed('moderate')&&<><Button disabled={busy||!player} onClick={()=>act('players:moderate',[player,'kick',reason])}>Kick</Button><Button disabled={busy||!player} onClick={()=>act('players:last-death-teleport',[player])}>Teleport to last death</Button><Button disabled={busy||!player} onClick={()=>act('players:notes',[player,reason])}>Save note</Button></>}{owner&&<Button disabled={busy||!player} onClick={()=>destructive('Heal saved offline player data?',()=>act('players:offline-heal',[player]))}>Offline heal</Button>}{allowed('bans')&&<><Button disabled={busy||!player} onClick={()=>destructive('Ban this player?',()=>act('players:moderate',[player,'ban',reason]))}>Ban</Button><Button disabled={busy||!player} onClick={()=>act('players:moderate',[player,'unban',reason])}>Unban</Button><Field label="Temporary ban (minutes)"><input type="number" min="1" max="525600" value={banMinutes} onChange={e=>setBanMinutes(e.target.value)}/></Field><Button disabled={busy||!player} onClick={()=>act('players:temp-ban',[player,Number(banMinutes),reason])}>Temp ban</Button></>}{allowed('whitelist')&&<><Button disabled={busy||!player} onClick={()=>act('players:moderate',[player,'whitelist-add'])}>Whitelist</Button><Button disabled={busy||!player} onClick={()=>act('players:moderate',[player,'whitelist-remove'])}>Remove whitelist</Button></>}{allowed('op')&&<><Button disabled={busy||!player} onClick={()=>destructive('Grant Minecraft operator status?',()=>act('players:moderate',[player,'op']))}>OP</Button><Button disabled={busy||!player} onClick={()=>act('players:moderate',[player,'deop'])}>Deop</Button></>}{allowed('audit')&&<Button disabled={busy} onClick={()=>void run(async()=>setPlayerDetails(await call('players:moderation-history',[selected])))}>Moderation history</Button>}</div><Json value={playerDetails}/></>}
   {tab==='Worlds'&&tabAllowed(tab)&&<><h3>Worlds</h3>{worlds.map(w=><div className="remote-row" key={w.name}><div><strong>{w.name}</strong><span className="remote-subtle"> {w.active?'Active · ':''}{bytes(w.sizeBytes)}</span>{w.metadata!=null&&<details><summary>Metadata and seed</summary><Json value={w.metadata}/></details>}</div><Button primary={world===w.name} disabled={busy} onClick={()=>setWorld(w.name)}>Select</Button></div>)}<Field label="World name"><input value={world} onChange={e=>setWorld(e.target.value)}/></Field><Field label="New world / destination name"><input value={newWorld} onChange={e=>setNewWorld(e.target.value)}/></Field><div className="remote-actions">{allowed('worlds')&&<><Button disabled={busy||!world} onClick={()=>act('worlds:switch',[world])}>Use world</Button><Button disabled={busy||!world} onClick={()=>destructive('Archive this world?',()=>act('worlds:delete',[world]))}>Delete world</Button></>}{allowed('world-duplicate')&&<Button disabled={busy||!world||!newWorld} onClick={()=>act('worlds:duplicate',[world,newWorld])}>Duplicate</Button>}{allowed('world-rename')&&<Button disabled={busy||!world||!newWorld} onClick={()=>act('worlds:rename',[world,newWorld])}>Rename</Button>}{allowed('world-import')&&<Button disabled={busy||!newWorld} onClick={()=>transfer('import-world',newWorld)}>Import local world folder</Button>}{allowed('world-export')&&<Button disabled={busy||!world} onClick={()=>transfer('export-world',world)}>Export world archive</Button>}</div>{owner&&<><Field label="Seed for new world"><input value={seed} onChange={e=>setSeed(e.target.value)} maxLength={80}/></Field><Button disabled={busy||!newWorld||!seed} onClick={()=>act('worlds:seed-config',[newWorld,seed])}>Configure new world seed</Button></>}</>}
   {tab==='Backups'&&tabAllowed(tab)&&<><h3>Backups</h3>{backups.map(b=><div className="remote-row" key={b.name}><div><strong>{b.displayName??b.name}</strong><p className="remote-subtle">{fmt(b.createdAt)} · {bytes(b.compressedBytes??b.totalBytes)}</p></div><Button primary={backup===b.name} disabled={busy} onClick={()=>setBackup(b.name)}>Select</Button></div>)}<Field label="Backup name / ID"><input value={backup} onChange={e=>setBackup(e.target.value)}/></Field><Field label="New backup display name"><input value={backupName} onChange={e=>setBackupName(e.target.value)}/></Field><div className="remote-actions">{allowed('backups')&&<><Button disabled={busy} onClick={()=>act('backups:create',[{name:backupName||'Remote backup'}])}>Create full backup</Button><Button disabled={busy||!backup} onClick={()=>act('backups:verify',[backup],'Integrity verified.')}>Verify</Button>{allowed('remote-backup-export')&&<Button disabled={busy||!backup} onClick={()=>transfer('export-backup',backup)}>Download archive</Button>}<Button disabled={busy||!backup} onClick={()=>destructive('Archive this backup?',()=>act('backups:delete',[backup]))}>Delete</Button></>}{allowed('restore')&&<Button disabled={busy||!backup} onClick={()=>destructive('Restore backup and replace matching server data?',()=>act('backups:restore',[backup]))}>Restore</Button>}{owner&&<Button disabled={busy} onClick={()=>transfer('import-backup','backup.tar.gz')}>Import verified archive</Button>}{allowed('backup-retain')&&<><Field label="Keep newest"><input type="number" min="1" max="1000" value={keep} onChange={e=>setKeep(e.target.value)}/></Field><Button disabled={busy} onClick={()=>destructive('Archive older backups?',()=>act('backups:retain',[Number(keep)]))}>Apply retention</Button></>}</div></>}
   {tab==='Files'&&owner&&<><h3>File manager</h3><div className="remote-actions"><strong>/{folder}</strong><Button disabled={busy||!folder} onClick={()=>void run(()=>browse(folder.split('/').slice(0,-1).join('/')))}>Up</Button></div>{files.map(f=><div className="remote-row" key={f.path}><div><strong>{f.type==='directory'?'Folder: ':''}{f.name}</strong><span className="remote-subtle"> {bytes(f.size)}</span></div><div className="remote-actions"><Button primary={file?.path===f.path} disabled={busy} onClick={()=>{setFile(f);setTarget('');setOriginal(null);setContent('');}}>Select</Button>{f.type==='directory'&&<Button disabled={busy} onClick={()=>void run(()=>browse(f.path))}>Open</Button>}</div></div>)}<Field label="Destination path / new item name (server relative)"><input value={target} onChange={e=>setTarget(e.target.value)}/></Field><div className="remote-actions"><Button disabled={busy||!target} onClick={()=>act('files:create',[folder?folder+'/'+target:target,'file'])}>New file</Button><Button disabled={busy||!target} onClick={()=>act('files:create',[folder?folder+'/'+target:target,'directory'])}>New folder</Button><Button disabled={busy||!target} onClick={()=>transfer('upload-file',folder?folder+'/'+target:target)}>Upload file</Button><Button disabled={busy||!target} onClick={()=>transfer('upload-folder',folder?folder+'/'+target:target)}>Upload folder</Button>{file&&<><Button disabled={busy} onClick={()=>transfer(file.type==='directory'?'download-folder':'download-file',file.path)}>Download selected</Button><Button disabled={busy||!target} onClick={()=>act('files:rename',[file.path,target])}>Rename</Button><Button disabled={busy} onClick={()=>destructive('Archive selected item?',()=>act('files:delete',[file.path]))}>Delete</Button><Button disabled={busy||!target} onClick={()=>act('files:archive',['create',file.path,folder?folder+'/'+target:target])}>Create archive</Button>{file.type==='file'&&<><Button disabled={busy||!target} onClick={()=>act('files:archive',['extract',file.path,folder?folder+'/'+target:target])}>Extract archive</Button><Button disabled={busy} onClick={()=>void run(async()=>{const data=await call<{content:string}>('files:read-text',[selected,file.path]);setOriginal(data.content);setContent(data.content);})}>Edit text</Button></>}</>}</div>{file&&original!==null&&<><Field label={`Editing ${file.path}`}><textarea className="remote-editor" rows={12} value={content} onChange={e=>setContent(e.target.value)}/></Field><div className="remote-actions"><Button disabled={busy||content===original} onClick={()=>void run(async()=>{await call('files:write-text',[selected,file.path,content,original]);setOriginal(content);},'File saved.')}>Save text</Button><Button disabled={busy} onClick={()=>setContent(original)}>Revert</Button></div></>}</>}
   {tab==='Companion'&&tabAllowed(tab)&&<><h3>Live Companion</h3><p>{live?.connected?'Connected':'Not connected'} · {live?.pluginVersion??'Unknown version'} · Players {live?.playersOnline??0} · TPS {live?.tps??'—'} · MSPT {live?.mspt??'—'}</p><div className="remote-items">{live?.players?.map(p=><Button key={p.name} primary={p.name===liveName} disabled={busy} onClick={()=>{setLiveName(p.name);setFrame(undefined);}}>{p.name}</Button>)}</div>{currentPlayer&&<><p>{currentPlayer.name} · {currentPlayer.world} · Health {currentPlayer.health??'—'} · Food {currentPlayer.food??'—'}</p>{allowed('moderate')&&<div className="remote-actions"><Button disabled={busy} onClick={()=>companionAction('heal')}>Heal</Button><Button disabled={busy} onClick={()=>companionAction('feed')}>Feed</Button><Field label="Game mode"><select value={gameMode} onChange={e=>setGameMode(e.target.value)}>{['survival','creative','adventure','spectator'].map(g=><option key={g}>{g}</option>)}</select></Field><Button disabled={busy} onClick={()=>companionAction('set_gamemode',{gamemode:gameMode})}>Set mode</Button><Field label="Target player"><input value={other} onChange={e=>setOther(e.target.value)}/></Field><Button disabled={busy||!other} onClick={()=>companionAction('teleport_to_player',{target:other})}>Teleport</Button></div>}{allowed('inventory-read')&&<><h4>Inventory and Ender Chest</h4><div className="remote-items">{currentPlayer.inventory?.map(s=><Button key={s.slot} primary={Number(slot)===s.slot} disabled={busy} onClick={()=>setSlot(String(s.slot))}>{s.slot}: {s.item} ×{s.amount}</Button>)}</div></>}{allowed('inventory-write')&&currentPlayer.inventoryWritable&&<div className="remote-actions"><Field label="Slot"><input value={slot} onChange={e=>setSlot(e.target.value)}/></Field><Field label="Destination slot"><input value={destination} onChange={e=>setDestination(e.target.value)}/></Field><Button disabled={busy||!stack?.revision||!currentPlayer.uuid} onClick={()=>companionAction('move_stack',{uuid:currentPlayer.uuid!,slot,destination,revision:stack!.revision!})}>Move stack</Button><Button disabled={busy||!stack?.revision||!currentPlayer.uuid} onClick={()=>destructive('Remove selected stack?',()=>companionAction('remove_stack',{uuid:currentPlayer.uuid!,slot,revision:stack!.revision!}))}>Remove</Button><Field label="Item ID"><input value={item} onChange={e=>setItem(e.target.value)}/></Field><Field label="Amount"><input value={amount} onChange={e=>setAmount(e.target.value)}/></Field><Button disabled={busy||!currentPlayer.uuid} onClick={()=>companionAction('give_stack',{uuid:currentPlayer.uuid!,slot,item,amount})}>Give stack</Button></div>}{owner&&currentPlayer.uuid&&<><Button disabled={busy} onClick={()=>void run(async()=>{const start=performance.now();const data=await call<{dataUrl?:string;remainingMs?:number}|null>('companion:get-last-frame',[selected,currentPlayer.uuid]);const left=Math.min(3000,data?.remainingMs??3000)-(performance.now()-start);setFrame(!document.hidden&&left>0&&data?.dataUrl?.startsWith('data:image/jpeg;base64,')?{url:data.dataUrl,left}:undefined);},'Requested latest consented frame.')}>Get consented game-view frame</Button>{frame&&<img className="remote-pov" src={frame.url} alt="Player-shared Minecraft view"/>}</>}</>}</>}
   {tab==='Monitoring'&&tabAllowed(tab)&&state.connected&&<OperationsPanel key={selected} id={selected} owner={false} load={id=>call<OperationsView>('operations:read',[id])}/>}
   {tab==='Software'&&tabAllowed(tab)&&<><h3>Installed software and repository updates</h3><RemoteSoftware data={software}/><p>Server software installation and host Java configuration remain local in this release.</p></>}
   </>}</section></div>
  </>}
 </div>;
}
