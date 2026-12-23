import type { RepositoryRelease } from './repository';
export type PlannedRelease = RepositoryRelease & {project:string};
export function missingUpdateDependencies(plans: PlannedRelease[][], selected: PlannedRelease[], installed: Map<string,string>, unknownInstalled: boolean): PlannedRelease[] {
  const chosen = new Map<string,PlannedRelease>();
  const names = new Map<string,string>();
  for (const item of [...selected,...plans.flat()]) {
    const prior=chosen.get(item.project);
    if(prior && prior.id!==item.id) throw Error('Conflicting required versions for '+item.project);
    const name=item.fileName.toLowerCase();
    if(names.has(name)&&names.get(name)!==item.project) throw Error('Dependency filename collision.');
    names.set(name,item.project);chosen.set(item.project,item);
  }
  const roots=new Set(selected.map(item=>item.project));
  const missing: PlannedRelease[]=[];
  for(const item of chosen.values()) {
    if(roots.has(item.project)) continue;
    const existing=installed.get(item.project);
    if(existing===item.sha1.toLowerCase()) continue;
    if(existing) throw Error('Installed dependency has a different version: '+item.fileName);
    if(unknownInstalled) throw Error('Cannot safely identify every installed JAR. Install missing dependencies manually: '+item.fileName);
    missing.push(item);
  }
  return missing;
}
