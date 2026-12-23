export function verifyUpdateDependencies(plan: {id:string;sha1:string;fileName:string}[], releaseId:string, available: ReadonlySet<string>): void {
  if (!plan.some(item=>item.id===releaseId)) throw Error('Update release missing from dependency plan.');
  for (const item of plan) {
    if (item.id===releaseId) continue;
    if (!available.has(item.sha1.toLowerCase())) throw Error('Required dependency is missing or has a different version: '+item.fileName+'. Install the required version or include its update, then retry. No files were changed.');
  }
}
