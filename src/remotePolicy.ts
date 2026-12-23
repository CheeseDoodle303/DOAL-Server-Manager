import { validKind, type TransferKind } from './remoteTransfers.ts';
// The network API is intentionally smaller than the local Electron IPC API.
export const remoteReads = new Set([
  'servers:get','servers:statuses','servers:status','servers:detect','remote:console','operations:read',
  'console:get-data','players:search','players:details','players:analytics','players:history','players:get','players:access-lists','players:ban-list','players:moderation-history',
  'worlds:list','worlds:details','backups:list','companion:get-status','companion:get-last-frame',
  'files:browse','files:read-text','files:progress','remote:transfer-read','repository:updates','servers:jars',
]);
export const remoteWrites = new Set([
  'servers:start','servers:stop','servers:restart','servers:force-stop','servers:command',
  'players:moderate','players:access-update','players:temp-ban','players:last-death-teleport','players:offline-heal','players:notes','companion:send-command',
  'worlds:switch','worlds:duplicate','worlds:rename','worlds:delete','worlds:seed-config',
  'backups:create','backups:verify','backups:restore','backups:delete','backups:retain',
  'files:create','files:rename','files:delete','files:write-text','files:archive','remote:transfer-begin','remote:transfer-write','remote:transfer-finish','remote:transfer-cancel',
]);
const arity:Record<string,[number,number]>={
 'servers:get':[0,0],'servers:statuses':[0,0],'servers:status':[1,1],'servers:detect':[1,1],'operations:read':[1,1],
 'remote:console':[1,2],'console:get-data':[1,1],'players:search':[1,2],'players:details':[2,2],'players:analytics':[1,1],'players:history':[1,1],'players:get':[1,1],'players:access-lists':[1,1],'players:ban-list':[1,1],'players:moderation-history':[1,1],
 'worlds:list':[1,1],'worlds:details':[1,1],'backups:list':[1,1],'companion:get-status':[1,1],'companion:get-last-frame':[2,2],
 'files:browse':[1,2],'files:read-text':[2,2],'files:progress':[1,1],'repository:updates':[1,1],'servers:jars':[1,1],
 'servers:start':[1,1],'servers:stop':[1,1],'servers:restart':[1,1],'servers:force-stop':[2,2],'servers:command':[2,2],
 'players:moderate':[3,4],'players:access-update':[3,3],'players:temp-ban':[3,4],'players:last-death-teleport':[2,2],'players:offline-heal':[2,2],'players:notes':[3,3],'companion:send-command':[3,3],
 'worlds:switch':[2,2],'worlds:duplicate':[3,3],'worlds:rename':[3,3],'worlds:delete':[2,2],'worlds:seed-config':[3,3],
 'backups:create':[1,2],'backups:verify':[2,2],'backups:restore':[2,2],'backups:delete':[2,2],'backups:retain':[2,2],
 'remote:transfer-begin':[3,5],'remote:transfer-write':[5,5],'remote:transfer-read':[4,4],'remote:transfer-finish':[3,3],'remote:transfer-cancel':[3,3],
 'files:create':[3,3],'files:rename':[3,3],'files:delete':[2,2],'files:write-text':[4,4],'files:archive':[4,4],
};
export function remoteCall(channel:unknown,args:unknown): asserts args is unknown[] {
 if(typeof channel!=='string'||(!remoteReads.has(channel)&&!remoteWrites.has(channel))||!Array.isArray(args))throw Error('Remote action is not supported.');
 const [min,max]=arity[channel];if(args.length<min||args.length>max)throw Error('Invalid remote action arguments.');
 if(min&& (typeof args[0]!=='string'||!args[0]||args[0].length>128))throw Error('Invalid server scope.');
 if(channel.startsWith('remote:transfer-')&&!validKind(args[1]))throw Error('Invalid transfer mode.');
 if(channel==='servers:force-stop'&&args[1]!==true)throw Error('Force stop requires explicit confirmation.');
 if(channel==='files:write-text'&&(typeof args[2]!=='string'||typeof args[3]!=='string'))throw Error('An original file revision is required.');
 if(channel==='backups:create'&&args.length===2){const o=args[1];if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).some(k=>!['name','description','world'].includes(k)))throw Error('Invalid backup options.');for(const v of Object.values(o))if(typeof v!=='string'||v.length>300)throw Error('Invalid backup options.');}
}
export const policyChannel=(channel:string,args:unknown[]=[])=>channel.startsWith('remote:transfer-')?({'upload-file':'files:create','upload-folder':'files:create','import-world':'worlds:import','import-backup':'backups:import-archive','download-file':'files:read-text','download-folder':'files:browse','export-world':'worlds:export','export-backup':'remote:backup-export'} as Record<TransferKind,string>)[args[1] as TransferKind]:channel==='remote:console'?'servers:console-output':channel;
export function privateAddress(value:unknown):value is string {
 if(typeof value!=='string'||!/^\d{1,3}(\.\d{1,3}){3}$/.test(value))return false;
 const p=value.split('.').map(Number);if(p.some(n=>n>255)||p.join('.')!==value)return false;
 return p[0]===10||p[0]===127||p[0]===192&&p[1]===168||p[0]===172&&p[1]>=16&&p[1]<=31||p[0]===100&&p[1]>=64&&p[1]<=127;
}
export function remotePort(value:unknown):value is number{return typeof value==='number'&&Number.isInteger(value)&&value>=1024&&value<=65535;}
export function remotePath(value:unknown):asserts value is string{
 if(typeof value!=='string'||!value||value.length>512||value.startsWith('/')||value.includes('\\')||value.split('/').some(p=>!p||p==='.'||p==='..'||p.startsWith('.')||/[<>:"|?*\x00-\x1f]/.test(p)||/[. ]$/.test(p)||/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(p)))throw Error('Invalid server-relative transfer path.');
}
