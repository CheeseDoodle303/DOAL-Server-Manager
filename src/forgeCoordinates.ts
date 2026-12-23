export type ForgeProvider = 'forge'|'neoforge';
export function coordinate(provider:ForgeProvider, version:string){
 if(provider==='forge' && !/^1\.(?:1[7-9]|2\d)(?:\.\d+)?-\d+(?:\.\d+){1,3}$/.test(version))throw Error('Unsupported Forge version.');
 if(provider==='neoforge' && !/^\d+\.\d+\.\d+$/.test(version))throw Error('Unsupported NeoForge version.');
 const group=provider==='forge'?'net/minecraftforge/forge':'net/neoforged/neoforge';
 const base=provider==='forge'?'https://maven.minecraftforge.net/':'https://maven.neoforged.net/releases/';
 const fileName=provider+'-'+version+'-installer.jar';
 return {base,group,fileName,url:base+group+'/'+version+'/'+fileName,args:'libraries/'+group+'/'+version+'/win_args.txt'};
}
export function parseForgeVersions(provider:ForgeProvider,xml:string){
 return [...new Set([...xml.matchAll(/<version>([^<]+)<\/version>/g)].map(m=>m[1]).filter(v=>{try{coordinate(provider,v);return true}catch{return false}}))].reverse();
}
export function forgeLaunch(name:string){
 const m=/^(forge|neoforge)-(.+)-installer\.jar$/.exec(name);
 return m?coordinate(m[1] as ForgeProvider,m[2]).args:undefined;
}
