import { useEffect, useState } from 'react';
import type { RepositoryProject, RepositoryRelease, RepositoryTarget, RepositoryUpdate } from './repository';
export function RepositoryPanel({serverId,running,onInstalled,readOnly=false}:{serverId:string;running:boolean;onInstalled:()=>Promise<void>;readOnly?:boolean}) {
  const [updates,setUpdates]=useState<RepositoryUpdate[]>([]);
  const [checked,setChecked]=useState<string[]>([]);
  async function checkUpdates(){
    setBusy(true);setUpdates([]);setChecked([]);setMessage('Checking installed JARs...');
    try{const r=await window.doal.repositoryUpdates(serverId);if(!r.ok)throw Error(r.error);setUpdates(r.updates??[]);setMessage(`${r.updates?.length??0} updates; ${r.skipped?.length??0} unrecognized or unavailable JARs.`);}catch(e){setMessage(String(e));}finally{setBusy(false);}
  }
  async function applyUpdates(names:string[]){
    if(readOnly||running||busy||!names.length||!window.confirm(`Update ${names.length} JAR(s)? Previous files will be retained as disabled copies. Missing required dependencies may also be installed. Conflicts or unidentified installed JARs can block automatic dependency installation.`))return;
    setBusy(true);setMessage('Verifying and updating JARs...');
    try{const r=await window.doal.repositoryUpdate(serverId,names);if(!r.ok)throw Error(r.error);setUpdates([]);setChecked([]);setMessage(`Updated ${r.count} JARs. ${r.warning??''}`);await refreshHistory();await onInstalled();}catch(e){setMessage(String(e));}finally{setBusy(false);}
  }
  const [query,setQuery]=useState('');
  const [activity,setActivity]=useState<{id:string;at:number;actor:string;action:string;target?:string}[]>([]);
  const [historyError,setHistoryError]=useState('');
  async function refreshHistory(){try{setActivity(await window.doal.accountAction('repository-history',{serverId}) as typeof activity);setHistoryError('');}catch(e){setHistoryError(String(e));}}
  useEffect(()=>{setActivity([]);void refreshHistory();},[serverId]);
  const [projects,setProjects]=useState<RepositoryProject[]>([]);
  const [target,setTarget]=useState<RepositoryTarget>();
  const [selected,setSelected]=useState<RepositoryProject>();
  const [versions,setVersions]=useState<RepositoryRelease[]>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function search(){
    setBusy(true);setMessage('');setSelected(undefined);setVersions([]);setProjects([]);setTarget(undefined);
    try {const r=await window.doal.repositorySearch(serverId,query);if(!r.ok)throw Error(r.error);setProjects(r.projects??[]);setTarget(r.target);if(!r.projects?.length)setMessage('No compatible projects found.');}
    catch(e){setMessage(String(e));}finally{setBusy(false);}
  }
  async function choose(p:RepositoryProject){
    setSelected(p);setVersions([]);setBusy(true);setMessage('');
    try{const r=await window.doal.repositoryVersions(serverId,p.id);if(!r.ok)throw Error(r.error);setVersions(r.versions??[]);if(!r.versions?.length)setMessage('No compatible releases with verified download metadata.');}catch(e){setMessage(String(e));}finally{setBusy(false);}
  }
  async function install(v:RepositoryRelease){
    if(readOnly||!selected||running||busy)return;
    if(!window.confirm(`Install ${v.fileName} and its required dependencies from Modrinth? Third-party JARs run code on your server. Only install projects you trust.`))return;
    setBusy(true);setMessage('Downloading and verifying...');
    try{const r=await window.doal.repositoryInstall(serverId,selected.id,v.id);if(!r.ok)throw Error(r.error);setMessage('Installed '+r.fileName+' '+(r.warning??''));await refreshHistory();await onInstalled();}catch(e){setMessage(String(e));}finally{setBusy(false);}
  }
  return <section className="companion storage-meta" style={{marginBottom:16}}>
    <h3>Installed updates</h3>
    <button className="secondary-button" disabled={busy} onClick={()=>void checkUpdates()}>Check updates</button>
    <button className="secondary-button" disabled={readOnly||busy||running||!updates.length} onClick={()=>void applyUpdates(updates.map(u=>u.fileName))}>Update all JARs</button>
    <button disabled={readOnly||busy||running||!checked.length} onClick={()=>void applyUpdates(checked)}>Update selected ({checked.length})</button>
    {updates.map(u=><div className="companion-row" key={u.fileName}><input type="checkbox" aria-label={"Select "+u.fileName} checked={checked.includes(u.fileName)} onChange={e=>setChecked(old=>e.target.checked?[...old,u.fileName]:old.filter(n=>n!==u.fileName))}/><div>{u.fileName} → {u.release.number}{u.release.required?' (required dependencies checked before update)':''}</div><button disabled={readOnly||busy||running} onClick={()=>void applyUpdates([u.fileName])}>Update</button></div>)}
    <details><summary>Repository history</summary><button disabled={busy} onClick={()=>void refreshHistory()}>Refresh history</button>{historyError&&<p role="alert">{historyError}</p>}{activity.length?activity.map(entry=><p key={entry.id}>{new Date(entry.at).toLocaleString()} — {entry.actor}: {entry.action} {entry.target}</p>):<p>No recorded changes yet.</p>}</details>
    <h3>Browse Modrinth</h3><p>Search releases matching the detected server version and loader. Stop the server to install.</p>
    <form onSubmit={e=>{e.preventDefault();void search();}} style={{display:'flex',gap:8}}><input aria-label="Search Modrinth" value={query} maxLength={100} onChange={e=>setQuery(e.target.value)} placeholder="Search mods or plugins"/><button className="secondary-button" disabled={busy}>Search</button></form>
    {target&&<p>{target.loader} / Minecraft {target.version}</p>}
    {message&&<p role="status">{message}</p>}
    {projects.map(p=><div className="companion-row" key={p.id}><div><strong>{p.title}</strong><p>{p.author} — {p.description}</p></div><button className="secondary-button" disabled={busy} onClick={()=>void choose(p)}>Versions</button></div>)}
    {selected&&<h4>{selected.title} — compatible releases</h4>}
    {versions.map(v=><div className="companion-row" key={v.id}><div>{v.name} ({v.number})<p>{v.fileName}{v.required?' — required dependencies; installed automatically':''}</p></div><button className="secondary-button" disabled={readOnly||running||busy} onClick={()=>void install(v)}>Install</button></div>)}
  </section>;
}
