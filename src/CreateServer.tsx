import { useEffect, useState } from 'react';
import {nativeCompanionTarget} from './nativeCompanion';
import {useDialog} from './useDialog';
type Provider = Parameters<Window['doal']['getSoftwareVersions']>[0];
export default function CreateServer({onClose,onCreated,onOpen}:{onClose:()=>void;onCreated:(server:ManagedServer)=>void;onOpen:(server:ManagedServer)=>void}) {
 const dialog=useDialog();
 const [name,setName]=useState('Minecraft Server');
 const [provider,setProvider]=useState<Provider>('paper');
 const [versions,setVersions]=useState<string[]>([]);
 const [version,setVersion]=useState('');
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [created,setCreated]=useState<ManagedServer|null>(null);
 const [companion,setCompanion]=useState(true);
 const supportsCompanion=provider==='paper'||provider==='purpur'||provider==='fabric'&&version==='26.4.1'||!!nativeCompanionTarget(provider+'-'+version+'-installer.jar');
 const [retry,reload]=useState(0);
 useEffect(()=>{let active=true;setLoading(true);setVersions([]);setVersion('');setMessage('');window.doal.getSoftwareVersions(provider).then(r=>{if(!active)return;if(!r.ok||!r.versions?.length)throw Error(r.error||'No releases were returned. Try again or choose different software.');setVersions(r.versions);setVersion(r.versions[0]||'');}).catch(e=>{if(active)setMessage(String(e));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[provider,retry]);
 async function create(){setBusy(true);setMessage('Creating server folder...');try{const result=await window.doal.addExistingServer(true,name.trim());if(!result)throw Error('Creation cancelled');if('error' in result)throw Error(result.error);const server=result.server;setCreated(server);onCreated(server);setMessage('Downloading server software...');const installed=await window.doal.installServerSoftware(server.id,provider,version);if(!installed.ok||!installed.fileName)throw Error(installed.error||'Download failed');const selected=await window.doal.setActiveServerJar(server.id,installed.fileName);if(!selected.ok)throw Error(selected.error||'Could not select startup JAR');if(companion&&supportsCompanion){setMessage('Installing Companion...');const c=await window.doal.installCompanionPlugin(server.id);if(!c.ok)throw Error('Companion installation failed');}setMessage('Server ready. Start it from the Console tab to accept the EULA and initialize the world.');}catch(e){setMessage(String(e));}finally{setBusy(false);}}
 return <dialog ref={dialog} onCancel={event=>{event.preventDefault();if(!busy)onClose()}} aria-label="Create server" className="create-dialog"><div><h2>Create server</h2><label>Server name <input disabled={busy||!!created} value={name} onChange={e=>setName(e.target.value)}/></label><label>Software <select disabled={busy||!!created} value={provider} onChange={e=>setProvider(e.target.value as Provider)}>{(['vanilla','paper','purpur','fabric','forge','neoforge'] as const).map(p=><option key={p} value={p}>{p}</option>)}</select></label><label>{provider==='forge'||provider==='neoforge'?'Loader version':'Minecraft version'} <select disabled={loading||busy||!!created} value={version} onChange={e=>setVersion(e.target.value)}>{versions.map(v=><option key={v}>{v}</option>)}</select></label>{supportsCompanion&&<label><input type="checkbox" checked={companion} disabled={busy||!!created} onChange={e=>setCompanion(e.target.checked)}/> Install DOAL Companion</label>}<p>Uses your default server directory. Existing folders are never overwritten.</p>{!loading&&!versions.length&&!created&&<button onClick={()=>reload(n=>n+1)}>Retry version lookup</button>}<p role="status">{loading?'Loading versions...':message}</p><div style={{display:'flex',gap:10}}><button disabled={busy} onClick={onClose}>Close</button>{created?<button disabled={busy} onClick={()=>onOpen(created)}>Open server</button>:<button disabled={busy||loading||!version||!name.trim()} onClick={()=>void create()}>Create server</button>}</div></div></dialog>;
}
