export type StatGroups=Record<string,Record<string,number>>;
export function sanitizeStatistics(raw:unknown):StatGroups {
 const result:StatGroups=Object.create(null);
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return result;
 let remaining=100000;
 for(const [category,value] of Object.entries(raw)){
  if(!/^[a-z0-9_.-]+(?::[a-z0-9_/.-]+)?$/i.test(category)||['__proto__','constructor','prototype'].includes(category)||!value||typeof value!=='object'||Array.isArray(value))continue;
  const group:Record<string,number>=Object.create(null);
  for(const [key,n] of Object.entries(value)){
   if(remaining<=0)break;
   if(!/^[a-z0-9_.-]+(?::[a-z0-9_/.-]+)?$/i.test(key)||['__proto__','constructor','prototype'].includes(key)||typeof n!=='number'||!Number.isSafeInteger(n)||n<0)continue;
   group[key]=n;remaining--;
  }
  if(Object.keys(group).length)result[category]=group;
  if(remaining<=0)break;
 }
 return result;
}
export function customStat(groups:StatGroups,name:string,legacy?:string){
 const g=groups['minecraft:custom']??groups.custom;
 const n=g?.['minecraft:'+name]??g?.[name]??(legacy?(g?.['minecraft:'+legacy]??g?.[legacy]):undefined);
 return typeof n==='number'&&Number.isSafeInteger(n)&&n>=0?n:undefined;
}
export function rankedStats(groups:StatGroups,category:string,limit=10){
 const group=groups['minecraft:'+category]??groups[category];
 if(!group)return undefined;
 const entries=Object.entries(group).filter(([,v])=>Number.isSafeInteger(v)&&v>=0);
 return {total:entries.reduce((sum,[,value])=>sum+value,0),distinct:entries.filter(([,v])=>v>0).length,top:entries.filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,Math.max(0,Math.min(100,limit)))};
}
export const travelModes=['walk','sprint','crouch','swim','walk_under_water','walk_on_water','fall','climb','fly','aviate','boat','minecart','horse','pig','strider'] as const;
export function travelStats(groups:StatGroups){return travelModes.flatMap(mode=>{const cm=customStat(groups,mode+'_one_cm');return cm===undefined?[]:[{mode,cm}]}).sort((a,b)=>b.cm-a.cm)}
export const statMetrics=[['Damage dealt','damage_dealt',10,' HP'],['Damage taken','damage_taken',10,' HP'],['Damage blocked','damage_blocked_by_shield',10,' HP'],['Damage absorbed','damage_absorbed',10,' HP'],['Time since death','time_since_death',20,' s'],['Time since rest','time_since_rest',20,' s'],['Time sneaking','sneak_time',20,' s'],['Fish caught','fish_caught',1,''],['Animals bred','animals_bred',1,''],['Villager trades','traded_with_villager',1,''],['Items dropped','drop',1,''],['Raids won','raid_win',1,''],['Games left','leave_game',1,''],['Chests opened','open_chest',1,''],['Beds used','sleep_in_bed',1,''],['Interactions with crafting table','interact_with_crafting_table',1,''],['Interactions with furnace','interact_with_furnace',1,'']] as const;
