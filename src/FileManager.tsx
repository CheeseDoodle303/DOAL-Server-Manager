import {useEffect,useState} from 'react'
import './storage.css'
type Entry=NonNullable<Awaited<ReturnType<Window['doal']['browseServerFolder']>>['entries']>[number]
const drafts=new Map<string,{path:string;text:string;original:string}>()
export const sizeLabel=(bytes:number)=>bytes<1024?bytes+' B':bytes<1048576?(bytes/1024).toFixed(1)+' KB':(bytes/1048576).toFixed(1)+' MB'
export default function FileManager({serverId:id,running}:{serverId:string;running:boolean}){
 const [folder,openFolder]=useState('')
 const [files,setFiles]=useState<Entry[]>([])
 const [filter,setFilter]=useState('')
 const [globalResults,setGlobalResults]=useState<Entry[]|null>(null)
 async function searchAll(){
  setBusy(true);report('');try{const result=await window.doal.searchServerFiles(id,filter);if(!result.ok)throw Error(result.error);setGlobalResults(result.entries);setPage(0);choose(undefined);report(result.truncated?'Search limit reached; refine your query.':'Found '+result.entries.length+' items.')}catch(e){report(String(e))}finally{setBusy(false)}
 }
 const [sort,setSort]=useState('name')
 const [name,setName]=useState('')
 const [page,setPage]=useState(0)
 const [busy,setBusy]=useState(false)
 const [progress,setProgress]=useState<{done:number;total:number}|null>(null)
 const [find,setFind]=useState(''),[replacement,setReplacement]=useState('')
 useEffect(()=>{if(!busy){setProgress(null);return;}let active=true;const poll=()=>void window.doal.fileProgress(id).then(p=>{if(active)setProgress(p)}).catch(()=>{});poll();const timer=setInterval(poll,250);return()=>{active=false;clearInterval(timer)}},[busy,id])
 const [loading,setLoading]=useState(true)
 const [message,report]=useState('')
 const [revision,refresh]=useState(0)
 const [item,choose]=useState<Entry>()
 const [editor,edit]=useState(()=>drafts.get(id))
 const dirty=!!editor&&editor.original!==editor.text
 let validationError=''
 if(editor?.path.toLowerCase().endsWith('.json')){
   try{JSON.parse(editor.text.replace(/^\uFEFF/,''))}catch(e){validationError=e instanceof Error?e.message:'Invalid JSON'}
 }
 const lock=running||busy||loading||globalResults!==null
 const join=(s:string)=>folder?folder+'/'+s:s
 useEffect(()=>{
   let active=true
   setLoading(true)
   choose(undefined);setFiles([]);setPage(0)
   window.doal.browseServerFolder(id,folder).then(result=>{
     if(!active)return
     if(!result.ok)throw Error(result.error)
     setFiles(result.entries??[])
   }).catch(e=>{if(active)report(String(e))}).finally(()=>{if(active)setLoading(false)})
   return ()=>{active=false}
 },[id,folder,revision])
 useEffect(()=>{
   if(!dirty||!editor){drafts.delete(id);return}
   drafts.set(id,editor)
   const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
   window.addEventListener('beforeunload',guard)
   return ()=>window.removeEventListener('beforeunload',guard)
 },[id,dirty,editor])
 function discard(){
   if(dirty&&!window.confirm('Discard the unsaved changes in '+editor?.path+'?'))return false
   drafts.delete(id);edit(undefined);return true
 }
 function go(path:string){
   if(!discard())return
   setGlobalResults(null);openFolder(path);report('');setFilter('');setName('')
 }
 async function perform(action:()=>Promise<{ok:boolean;error?:string;cancelled?:boolean}>,note:string){
   setBusy(true);report('')
   try{
     const result=await action()
     if(result.cancelled)return
     if(!result.ok)throw Error(result.error)
     report(note);setName('');edit(undefined);drafts.delete(id);refresh(n=>n+1)
   }catch(e){report(String(e))}
   finally{setBusy(false)}
 }
 async function read(entry:Entry){
   if(!discard())return
   setBusy(true);report('')
   try{
     const result=await window.doal.readServerTextFile(id,entry.path)
     if(!result.ok)throw Error(result.error)
     const text=result.content??''
     edit({text,original:text,path:entry.path})
   }catch(error){report(String(error))}
   finally{setBusy(false)}
 }
 const parts=folder.split('/').filter(Boolean)
 const rows=(globalResults??files).filter(f=>f.name.toLowerCase().includes(filter.toLowerCase())).sort((a,b)=>sort==='size'?b.size-a.size:sort==='time'?b.modifiedAt-a.modifiedAt:a.type.localeCompare(b.type)||a.name.localeCompare(b.name))
 const invalid=!name.trim()||/[<>:"/\\|?*]/.test(name)||/[. ]$/.test(name)
 return <div className="companion storage">
   <h2>Server files</h2>
   <p>{running?'Stop this server to edit files.':'Changes are backed up in .doal-recovery. Archived items stay on disk.'}</p>
   <nav aria-label="Current directory" className="companion-row">
     <button disabled={busy} onClick={()=>go('')}>Root</button>
     {parts.map((part,index)=><button key={index} disabled={busy} onClick={()=>go(parts.slice(0,index+1).join('/'))}>{part}</button>)}
     <button disabled={busy} onClick={()=>refresh(n=>n+1)}>Refresh</button>
   </nav>
   <div role="status">{busy?'Working…':loading?'Reading folder…':message}</div>{busy&&<><progress aria-label="File operation in progress" max={progress?.total||undefined} value={progress?.total?Math.min(progress.done,progress.total):undefined}/>{progress&&<small>{sizeLabel(progress.done)}{progress.total?` / ${sizeLabel(progress.total)} (${Math.floor(Math.min(100,100*progress.done/progress.total))}%)`:" processed"}</small>}</>}
   {editor?<div className="companion">
     <b>{editor.path}{dirty?' · Unsaved':''}</b><small>{editor.text.split('\n').length} lines · {sizeLabel(new TextEncoder().encode(editor.text).length)}</small>
     <div className="companion-row"><input aria-label="Find text" placeholder="Find text" value={find} onChange={e=>setFind(e.target.value)}/><input aria-label="Replacement text" placeholder="Replace with" value={replacement} onChange={e=>setReplacement(e.target.value)}/><small>{find?`${editor.text.split(find).length-1} matches`:''}</small><button disabled={running||busy||!find||!editor.text.includes(find)} onClick={()=>{if(window.confirm('Replace all exact matches in this draft?'))edit({...editor,text:editor.text.split(find).join(replacement)})}}>Replace all</button><button disabled={running||busy||!editor.path.toLowerCase().endsWith('.json')||!!validationError} onClick={()=>edit({...editor,text:JSON.stringify(JSON.parse(editor.text.replace(/^\uFEFF/,'')),null,2)+'\n'})}>Format JSON</button><button disabled={running||busy||!dirty} onClick={()=>{if(window.confirm('Revert draft to the loaded contents?'))edit({...editor,text:editor.original})}}>Revert draft</button></div>
     <textarea aria-label="File contents" spellCheck={false} value={editor.text} readOnly={running||busy} onChange={e=>edit({...editor,text:e.target.value})}/>
     <div role="status">{validationError?`Invalid JSON: ${validationError}`:dirty?'Unsaved changes':'No unsaved changes'}</div>
     <div className="companion-row">
       <button disabled={running||busy||loading||!dirty||!!validationError} onClick={()=>perform(()=>window.doal.writeServerTextFile(id,editor.path,editor.text,editor.original),'Saved '+editor.path)}>Save</button>
       <button disabled={busy} onClick={discard}>Close editor</button>
     </div>
   </div>:<>
     <div className="companion-row">
       <input type="search" aria-label="Filter files" placeholder="Filter folder" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);choose(undefined)}}/>
       <button disabled={busy||loading||filter.trim().length<2} onClick={()=>void searchAll()}>Search entire server</button>{globalResults&&<button onClick={()=>{setGlobalResults(null);setPage(0);choose(undefined)}}>Back to folder</button>}
       <select aria-label="Sort files" value={sort} onChange={e=>{setSort(e.target.value);setPage(0)}}><option value="name">Name</option><option value="size">Largest first</option><option value="time">Newest first</option></select>
       <button disabled={lock} onClick={()=>perform(()=>window.doal.transferItem(id,'import','',folder),'File imported')}>Import file</button>
       <button disabled={lock} onClick={()=>perform(()=>window.doal.transferItem(id,'import-folder','',folder),'Folder imported')}>Import folder</button>
     </div>
     <div className="companion-row">
       <input aria-label="Item name" value={name} onChange={e=>setName(e.target.value)} placeholder="New name"/>
       {(['file','directory'] as const).map(kind=><button key={kind} disabled={lock||invalid} onClick={()=>perform(()=>window.doal.createServerFileItem(id,join(name),kind),'Created '+name)}>{kind==='file'?'New file':'New folder'}</button>)}
     </div>
     {item&&<div className="companion-row">
       <b>{item.name}</b>
       <button disabled={lock||invalid||name===item.name} onClick={()=>perform(()=>window.doal.renameServerFileItem(id,item.path,name),'Renamed item')}>Rename</button>
       <button disabled={lock} onClick={()=>perform(()=>window.doal.transferItem(id,'export',item.path,''),'Exported '+item.name)}>Export</button>
       <button disabled={lock} onClick={()=>{if(window.confirm('Move '+item.path+' to .doal-recovery?'))void perform(()=>window.doal.deleteServerFileItem(id,item.path),'Archived '+item.name)}}>Archive</button>
       <button disabled={lock} onClick={()=>{if(window.confirm('Create compressed archive of '+item.path+'?'))void perform(()=>window.doal.fileArchive(id,'create',item.path,item.path+'.tar.gz'),'Archive created')}}>Compress .tar.gz</button>
       {item.type==='file'&&/\.(?:tar\.gz|tgz)$/i.test(item.name)&&<button disabled={lock} onClick={()=>{if(window.confirm('Extract into a new folder? Existing files will not be overwritten.'))void perform(()=>window.doal.fileArchive(id,'extract',item.path,item.path.replace(/\.(?:tar\.gz|tgz)$/i,'')+'-extracted'),'Archive extracted')}}>Extract archive</button>}
       <FileTransfer key={item.path} lock={lock} item={item} run={(mode,target)=>perform(()=>window.doal.transferItem(id,mode,item.path,target),'Transferred to '+target)}/>
     </div>}
     <div className="storage-list">
       {!loading&&!rows.length&&<p>{filter?'No matches.':'This folder is empty.'}</p>}
       {rows.slice(page*100,page*100+100).map(file=><div className="storage-row" key={file.path}>
         <button disabled={busy} onClick={()=>file.type==='directory'?go(file.path):read(file)}>{globalResults?file.path:file.name}{file.type==='directory'?'/':''}</button>
         <span>{file.type==='file'?sizeLabel(file.size):'Folder'}</span>
         <span>{new Date(file.modifiedAt).toLocaleString()}</span>
         <button aria-pressed={item===file} disabled={busy} onClick={()=>{choose(item===file?undefined:file);setName(item===file?'':file.name)}}>Actions</button>
       </div>)}
     </div>
     {rows.length>100&&<div className="companion-row"><button disabled={!page} onClick={()=>setPage(n=>n-1)}>Previous</button>{page+1} / {Math.ceil(rows.length/100)}<button disabled={(page+1)*100>=rows.length} onClick={()=>setPage(n=>n+1)}>Next</button></div>}
   </>}
 </div>
}
function FileTransfer({item,lock,run}:{item:Entry;lock:boolean;run:(mode:'copy'|'move',target:string)=>void}){
 const [target,setTarget]=useState(item.path)
 return <>
   <input aria-label="Destination relative to server root" placeholder="Folder/filename" value={target} onChange={e=>setTarget(e.target.value)}/>
   {(['copy','move'] as const).map(mode=><button key={mode} disabled={lock||!target||target===item.path} onClick={()=>run(mode,target)}>{mode==='copy'?'Copy to':'Move to'}</button>)}
 </>
}
