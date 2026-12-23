export type RepositoryTarget = { version: string; loader: string; category: 'mod' | 'plugin' };
export type RepositoryProject = { id: string; title: string; description: string; author: string };
export type RepositoryRelease = { id: string; name: string; number: string; fileName: string; url: string; sha1: string; required: number };
export function repositoryTarget(software: string, version: string | null): RepositoryTarget {
  const loader = software.toLowerCase();
  if (!version || !/^\d+\.\d+(?:\.\d+)?$/.test(version)) throw Error('Select a server JAR with a detectable Minecraft release version first.');
  if (['paper','purpur','spigot'].includes(loader)) return {version, loader, category:'plugin'};
  if (['fabric','forge','neoforge'].includes(loader)) return {version, loader, category:'mod'};
  throw Error('Repository installation requires a detected supported mod loader or plugin server.');
}
export function repositoryId(id: string) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9]{1,32}$/.test(id)) throw Error('Invalid repository identifier.');
  return id;
}
export function searchPath(target: RepositoryTarget, query: string) {
  if (typeof query !== 'string' || query.length > 100) throw Error('Invalid search query.');
  return '/search?' + new URLSearchParams({query:query.trim(),limit:'20',facets:JSON.stringify([[`project_type:${target.category}`],[`versions:${target.version}`],[`categories:${target.loader}`]])});
}
export function releases(data: unknown, target: RepositoryTarget): RepositoryRelease[] {
  if (!Array.isArray(data)) throw Error('Invalid repository response.');
  return data.flatMap((v): RepositoryRelease[] => {
    if (!v || typeof v.id !== 'string' || !/^[a-zA-Z0-9]{1,32}$/.test(v.id) || !Array.isArray(v.game_versions) || !v.game_versions.includes(target.version) || !Array.isArray(v.loaders) || !v.loaders.includes(target.loader) || !Array.isArray(v.files) || !Array.isArray(v.dependencies)) return [];
    const f = v.files.find((f: any) => f?.primary) ?? v.files[0];
    if (!f || typeof f.filename !== 'string' || !/^[\w.+-]+\.jar$/i.test(f.filename) || typeof f.hashes?.sha1 !== 'string' || !/^[a-f0-9]{40}$/i.test(f.hashes.sha1) || typeof f.url !== 'string') return [];
    let url: URL; try { url = new URL(f.url); } catch { return []; }
    if (url.protocol !== 'https:' || url.hostname !== 'cdn.modrinth.com' || url.port || url.username || url.password) return [];
    return [{id:v.id,name:String(v.name ?? v.id),number:String(v.version_number ?? ''),fileName:f.filename,url:url.href,sha1:f.hashes.sha1,required:v.dependencies.filter((d: any)=>d?.dependency_type==='required').length}];
  }).slice(0,50);
}
export async function repositoryJson(route: string): Promise<unknown> {
  const response = await fetch('https://api.modrinth.com/v2'+route,{headers:{'User-Agent':'DOAL-Server-Management/1.0',Accept:'application/json'},signal:AbortSignal.timeout(20000),redirect:'error'});
  if (!response.ok) throw Error('Modrinth returned HTTP '+response.status);
  return response.json();
}

// Resolve required dependencies before writing any server files.
export async function dependencyPlan(project: string, version: string, target: RepositoryTarget, request = repositoryJson): Promise<(RepositoryRelease & {project:string})[]> {
  const chosen = new Map<string, string>();
  const active = new Set<string>();
  const conflicts: {project:string;version:string}[] = [];
  const result: (RepositoryRelease & {project:string})[] = [];
  const params = new URLSearchParams({loaders:JSON.stringify([target.loader]),game_versions:JSON.stringify([target.version])});
  async function visit(projectId: string, versionId?: string) {
    if (chosen.size >= 32 || active.size >= 16) throw Error('Dependency graph exceeds safety limit.');
    const data = versionId ? [await request('/version/'+repositoryId(versionId))] : await request('/project/'+repositoryId(projectId)+'/version?'+params);
    if (!Array.isArray(data)) throw Error('Invalid dependency response.');
    const release = releases(data,target)[0];
    if (!release) throw Error('No compatible dependency release found.');
    const raw = data.find(v=>v?.id===release.id);
    const actual = repositoryId(raw.project_id);
    if (projectId && actual !== projectId) throw Error('Dependency project mismatch.');
    if (active.has(actual)) throw Error('Circular required dependency.');
    if (chosen.has(actual)) {
      if (chosen.get(actual)!==release.id) throw Error('Conflicting dependency versions.');
      return;
    }
    chosen.set(actual,release.id); active.add(actual);
    for (const d of raw.dependencies) {
      if(d?.dependency_type==='incompatible'){conflicts.push({project:d.project_id?repositoryId(d.project_id):'',version:d.version_id?repositoryId(d.version_id):''});continue;}
      if (d?.dependency_type !== 'required') continue;
      if (!d.project_id && !d.version_id) throw Error('Required external dependency must be installed manually.');
      await visit(d.project_id || '',d.version_id || undefined);
    }
    active.delete(actual); result.push({...release,project:actual});
  }
  await visit(repositoryId(project),repositoryId(version));
  if (new Set(result.map(v=>v.fileName.toLowerCase())).size !== result.length) throw Error('Dependency filename collision.');
  for(const conflict of conflicts){if(result.some(v=>conflict.version?v.id===conflict.version:!!conflict.project&&v.project===conflict.project))throw Error("Incompatible projects in dependency plan.");}
  return result;
}

export type RepositoryUpdate = { fileName: string; sha1: string; project: string; current: string; release: RepositoryRelease };
export function selectUpdate(data: unknown, target: RepositoryTarget, current: string, published: string) {
  if (!Array.isArray(data) || !Number.isFinite(Date.parse(published))) return undefined;
  const candidates = data.filter(v => v?.version_type === 'release' && v.id !== current && Date.parse(v.date_published) > Date.parse(published));
  candidates.sort((a,b) => Date.parse(b.date_published)-Date.parse(a.date_published));
  return releases(candidates,target)[0];
}

// Check both directions of declared incompatibility across the proposed final set.
export type CompatibilityRelease={project:string;id:string;incompatible:{project:string;version:string}[]};
export function compatibilityRelease(raw:unknown):CompatibilityRelease{
 const v=raw as {project_id:string;id:string;dependencies?:{dependency_type:string;project_id?:string;version_id?:string}[]};
 if(!v||!Array.isArray(v.dependencies))throw Error('Missing compatibility metadata.');
 return {project:repositoryId(v.project_id),id:repositoryId(v.id),incompatible:v.dependencies.filter(d=>d?.dependency_type==='incompatible').map(d=>({project:d.project_id?repositoryId(d.project_id):'',version:d.version_id?repositoryId(d.version_id):''}))};
}
export function assertRepositoryCompatibility(planned:CompatibilityRelease[],installed:CompatibilityRelease[]){
 const versions=new Map<string,CompatibilityRelease>();
 for(const v of [...installed,...planned]){const old=versions.get(v.project);if(old&&old.id!==v.id)throw Error('Conflicting versions of project '+v.project);versions.set(v.project,v);}
 const changed=new Set(planned.map(v=>v.project));
 for(const v of versions.values())for(const conflict of v.incompatible)for(const other of versions.values()){if(!(changed.has(v.project)||changed.has(other.project))||v.project===other.project)continue;if(conflict.version?other.id===conflict.version:!!conflict.project&&other.project===conflict.project)throw Error('Incompatible projects: '+v.project+' and '+other.project);}
}
