import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {app,safeStorage} from 'electron';
import {privateAddress,remotePort} from './remotePolicy';
import {relayRegistration,type RelayRegistration} from './remoteRelay';
export type HostPreferences={address:string;port:number;auto:boolean;relay?:RelayRegistration};
export function secureAvailable(){return safeStorage.isEncryptionAvailable()&&(process.platform!=='linux'||safeStorage.getSelectedStorageBackend()!=='basic_text');}
const location=(name:string)=>path.join(app.getPath('userData'),name+'.enc');
export async function loadRemote<T>(name:string):Promise<T|null>{const data=await fs.readFile(location(name)).catch(e=>{if(e.code==='ENOENT')return null;throw e;});if(!data)return null;if(!secureAvailable())throw Error('Unlock the operating system credential store.');try{return JSON.parse(safeStorage.decryptString(data)) as T;}catch{throw Error('Saved remote credentials could not be unlocked. Existing data preserved.');}}
export async function saveRemote<T>(name:string,value:T|null){const file=location(name);if(value===null){await fs.rm(file,{force:true});return;}if(!secureAvailable())throw Error('Secure credential storage is unavailable.');const temporary=file+'.'+randomUUID()+'.tmp';try{await fs.writeFile(temporary,safeStorage.encryptString(JSON.stringify(value)),{mode:0o600,flag:'wx'});await fs.rename(temporary,file);}finally{await fs.rm(temporary,{force:true});}}
export function validateHostPreferences(value:unknown):value is HostPreferences{if(!value||typeof value!=='object')return false;const p=value as HostPreferences;return privateAddress(p.address)&&remotePort(p.port)&&typeof p.auto==='boolean'&&(!p.relay||relayRegistration(p.relay));}
