import { RemoteHost, RemoteClient, hostAddresses, type SavedHost, type SavedClient } from './remoteTransport';
import { createRegistration, publicRelay } from './remoteRelay';
import { loadRemote, saveRemote, validateHostPreferences, secureAvailable, type HostPreferences } from './remotePreferences';
import { RemoteTransfers, MAX_TRANSFER, MAX_EXPANDED, validKind, uploading, type TransferKind } from './remoteTransfers';
import { runClientTransfer, type TransferProgress } from './remoteTransferClient';
import { remoteReads, remoteWrites, remoteCall, policyChannel, remotePath, privateAddress, remotePort } from './remotePolicy';
import type { RemoteAccount } from './remoteTypes';
import { nativeCompanionTarget, nativeCompanionMetadata, nativeActions, nativeVersion } from './nativeCompanion';
import { SharedFrames } from './povFrames';
import { sanitizeStatistics } from './advancedStats';
import { loaderMinecraft, loaderUpgradeSource, publishLoaderUpgrade } from './forgeUpgrade';
import { createArchive, extractArchive, copyWithProgress, safeName } from './safeArchive';
import { compressedCopy, importBackupArchive, checkArchive, restoreArchive, type ArchiveRecord } from './backupLibrary';
import { readLevelMetadata, readPlayerMetadata, healPlayerData } from './worldMetadata';
import { forgeVersions, forgeLaunch, installForge } from './forgeInstall';
import { missingUpdateDependencies, type PlannedRelease } from './missingUpdateDependencies';
import { repositoryTarget, repositoryId, searchPath, releases, repositoryJson, dependencyPlan, selectUpdate, compatibilityRelease, assertRepositoryCompatibility, type CompatibilityRelease, type RepositoryUpdate } from './repository';
import {Desktop} from './desktop';
import {Scheduler,validateStep,type Step,type Condition,type Change,type Notice} from './scheduler';
import {Operations,nextRecovery,recoveryDelay,type Trigger,type Change as OperationsChange} from './operations';
import {Webhooks,type WebhookChange} from './webhook';
import {DiscordRelay,type Relay} from './discord';
import { registerMonitor,defaultServerDirectory } from './monitor';
import { setTimeout as delay } from 'node:timers/promises';
import { installDownload, paperVersions } from './software';
import {
  javaExecutable,
  launchStore,
  probeJava,
  validateLaunch,
  type LaunchOptions,
} from './launch';
import { companionEvent, inventoryActions, inventoryMode, parseSnapshot, validAction } from './companion';
import { createGunzip, inflateRawSync } from 'node:zlib';
import { app, BrowserWindow, Menu, dialog, ipcMain as electronIpc, shell, safeStorage } from 'electron';
// Apply before any window is created, including startup and recreated windows.
Menu.setApplicationMenu(null);
app.on('browser-window-created', (_event, win) => {
  win.removeMenu();
  win.setMenuBarVisibility(false);
});

import { pathToFileURL } from 'node:url';
import { accountAction, captureAccountSession, currentAccount, recordServerAction, remoteAccounts, withRemoteAccount } from './accountBridge';
import { authorizeDesktop, filterCompanion, serverPermission } from './desktopAuthorization';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import {
  createHmac,
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import started from 'electron-squirrel-startup';

// Keep legacy profiles accessible when the executable display name changes.
const profileDirectory = app.commandLine.getSwitchValue('user-data-dir');
if (profileDirectory && path.isAbsolute(profileDirectory)) app.setPath('userData', profileDirectory);
else if (app.isPackaged) app.setPath('userData', path.join(app.getPath('appData'), 'doal'));
type Handler=Parameters<typeof electronIpc.handle>[1]
const localActions=new Map<string,Handler>()
const remoteHandlers=new Map<string,Handler>()
const remoteTransfers=new RemoteTransfers()
const remoteHost=new RemoteHost(remoteAccounts,remoteDispatch,id=>remoteTransfers.revoke(id),value=>saveRemote('remote-host-identity',value))
const transferSweeper=setInterval(()=>void remoteTransfers.sweep().catch(()=>{}),60000);transferSweeper.unref();
const remoteClient=new RemoteClient(value=>saveRemote('remote-client-session',value))
let hostPreferences:HostPreferences|undefined;let hostStartupError='';let hostStorageBlocked=false;let clientStorageError='';let hostActionQueue=Promise.resolve<unknown>(undefined);let hostRetry:ReturnType<typeof setInterval>|undefined;
function hostState(){return {...remoteHost.state(),configuredAddress:hostPreferences?.address,configuredPort:hostPreferences?.port,auto:hostPreferences?.auto??false,relay:hostPreferences?.relay?publicRelay(hostPreferences.relay):undefined,startupError:hostStartupError||undefined};}
async function saveHostPreferences(next:HostPreferences){if(hostStorageBlocked)throw Error('Saved host credentials could not be unlocked. Existing data preserved.');if(!validateHostPreferences(next))throw Error('Invalid host preferences.');await saveRemote('remote-host-settings',next);hostPreferences=next;}
async function autoHost(){if(hostStorageBlocked||!hostPreferences?.auto||remoteHost.state().running||closing)return;const p=hostPreferences;try{if(!secureAvailable())throw Error('Secure credential storage is unavailable.');const interfaces=hostAddresses();const address=interfaces.includes(p.address)?p.address:p.relay?'127.0.0.1':undefined;if(!address)throw Error('Saved network interface is unavailable. Select a new interface.');remoteHost.configureRelay(p.relay);await remoteHost.start(address,p.port);hostStartupError='';}catch(e){hostStartupError=e instanceof Error?e.message:'Host startup failed.';}}
function serializeHost<T>(fn:()=>Promise<T>){const job=hostActionQueue.then(fn);hostActionQueue=job.catch(()=>{});return job;}
async function initConnectivity(){
 try{await remoteAccounts.load();const saved=await loadRemote<HostPreferences>('remote-host-settings');if(saved&&!validateHostPreferences(saved))throw Error('Saved remote host settings are invalid.');if(saved)hostPreferences=saved;else{try{const legacy=JSON.parse(await fs.readFile(path.join(app.getPath('userData'),'remote-host.json'),'utf8'));if(privateAddress(legacy.address)&&remotePort(legacy.port))hostPreferences={address:legacy.address,port:legacy.port,auto:false};}catch{/* no previous settings */}}remoteHost.restore(await loadRemote<SavedHost>('remote-host-identity'));}catch(e){hostStorageBlocked=true;hostStartupError=e instanceof Error?e.message:'Host credentials unavailable.';}
 try {
   const saved = await loadRemote<SavedClient>('remote-client-session');
   remoteClient.restore(saved);
 } catch (error) {
   clientStorageError = error instanceof Error ? error.message : 'Saved connection unavailable.';
 }
 remoteClient.startReconnect();
 // Don't block the window on a bind failure or a remote network outage.
 void serializeHost(autoHost);hostRetry=setInterval(()=>void serializeHost(autoHost),15000);hostRetry.unref();
}
let clientTransfer:AbortController|undefined;let clientProgress:TransferProgress|null=null;
const remoteConsole=new Map<string,{seq:number;entries:{seq:number;stream:string;text:string;timestamp:number}[]}>()
let activeApplicationRequests=0;
async function runDuringNormalOperation<T>(operation:()=>Promise<T>):Promise<T>{
  if(desktop.installingUpdate)throw Error('DOAL is installing an update.');
  activeApplicationRequests++;
  try{return await operation()}finally{activeApplicationRequests--}
}
function bufferRemoteConsole(id:string,stream:string,text:string){
 let log=remoteConsole.get(id);if(!log){if(remoteConsole.size>=64)remoteConsole.delete(remoteConsole.keys().next().value!);log={seq:0,entries:[]};remoteConsole.set(id,log);}
 log.entries.push({seq:++log.seq,stream,text:text.slice(-4096),timestamp:Date.now()});if(log.entries.length>160)log.entries.shift();
}
async function remoteDispatch(current:()=>RemoteAccount|null,channel:string,args:unknown[],device:string):Promise<unknown>{
 return runDuringNormalOperation(async()=>{
 remoteCall(channel,args);const actor=current();const policy=policyChannel(channel,args);
 if(!actor||!authorizeDesktop(actor,policy,args))throw Error('You do not have permission for this remote action.');
 const id=typeof args[0]==='string'?args[0]:'';
 if(id)getServer(id,await loadServers());
 const permitted=()=>{const a=current();return !!a&&a.id===actor.id&&authorizeDesktop(a,policy,args);};
 if(!permitted())throw Error('Your access changed.');
 if(remoteWrites.has(channel)&&!['remote:transfer-write','remote:transfer-cancel'].includes(channel))await remoteAccounts.audit(actor,'Remote request: '+channel,'Device '+device,id||undefined);
 if(!permitted())throw Error('Your access changed.');
 const result=await withRemoteAccount(current,async()=>{
  if(channel==='servers:start'||channel==='servers:restart'){
   const server=getServer(id,await loadServers());if(!permitted())throw Error('Your access changed.');
   // No remote Java path, JVM arguments, EULA acceptance, or host dialog.
   return withLaunchLock(id,()=>startServer(server,{},null,channel==='servers:restart',undefined,true,permitted));
  }
  if(channel==='servers:force-stop'){
   const running=processes.get(id);if(!running)return {ok:false,error:'No active server.'};if(!permitted())throw Error('Your access changed.');stopping.add(id);if(!running.child.kill('SIGKILL')){stopping.delete(id);return {ok:false,error:'Termination failed.'};}return {ok:true};
  }
  if(channel==='operations:read')return operations.view(id,true);
  if(channel==='remote:console'){
   const after=args[1]===undefined?0:args[1];if(typeof after!=='number'||!Number.isSafeInteger(after)||after<0)throw Error('Invalid console cursor.');
   const log=remoteConsole.get(id);return {cursor:log?.seq??0,reset:!!log&&(after>log.seq||after>0&&after<(log.entries[0]?.seq??1)-1),entries:log?.entries.filter(e=>after>log!.seq||e.seq>after)??[]};
  }
  if(channel.startsWith('remote:transfer-')){
   const kind=args[1] as TransferKind;const scope={device,server:id,kind};
   if(channel==='remote:transfer-read')return remoteTransfers.read(scope,args[2],args[3]);
   if(channel==='remote:transfer-write')return remoteTransfers.write(scope,args[2],args[3],args[4]);
   if(channel==='remote:transfer-cancel')return remoteTransfers.cancel(scope,args[2]);
   const server=getServer(id,await loadServers());
   if(channel==='remote:transfer-begin'){
    const target=validateRemoteTarget(kind,args[2]);
    if(uploading(kind)){if(args.length!==5)throw Error('Upload length and checksum required.');return remoteTransfers.beginUpload(scope,target,args[3],args[4]);}
    if(args.length!==3)throw Error('Invalid download arguments.');
    return remoteTransfers.beginDownload(scope,target,file=>remotePrepareDownload(server,kind,target,file,permitted));
   }
   if(channel==='remote:transfer-finish')return remoteTransfers.finish(scope,args[2],(file,target,valid)=>remotePublishUpload(server,kind,target,file,()=>valid()&&permitted()));
   throw Error('Unknown transfer operation.');
  }
  const handler=remoteHandlers.get(channel);if(!handler)throw Error('Remote action unavailable.');
  // Only allowlisted handlers that do not use Electron event.sender are reachable here.
  return handler(undefined as unknown as Electron.IpcMainInvokeEvent,...args);
 });
 const active=current();if(!active||active.id!==actor.id||!authorizeDesktop(active,policy,args))throw Error('Your access changed.');
 if(remoteWrites.has(channel)&&!['remote:transfer-write','remote:transfer-cancel'].includes(channel))await remoteAccounts.audit(active,'Remote result: '+channel,typeof result==='object'&&result&&'ok' in result&&result.ok===false?'Failed':'Completed',id||undefined).catch(()=>{});
 if(channel==='backups:create'&&result&&typeof result==='object'&&'ok' in result&&result.ok){notify({serverId:id,category:'backups',message:'Remote backup completed.'});operationEvent(id,'backup-complete');}
 if(channel==='servers:get')return (result as ManagedServer[]).filter(s=>serverPermission(active,'view',s.id)).map(({id,name})=>({id,name}));
 if(channel==='servers:statuses')return (result as ReturnType<typeof getRuntimeStatus>[]).filter(s=>serverPermission(active,'view',s.serverId)).map(s=>serverPermission(active,'players',s.serverId)?s:{...s,onlineNames:undefined});
 if(channel==='servers:status'&&!serverPermission(active,'players',id))return {...(result as ReturnType<typeof getRuntimeStatus>),onlineNames:undefined};
 if(channel==='companion:get-status')return filterCompanion(active,result as DOALCompanionStatus);
 return result;
 });
}

const authorizedWindows=new WeakMap<Electron.WebContents, string>()
const ipcMain={
 handle(channel:string,callback:Handler){
  if(['backups:create','servers:command'].includes(channel))localActions.set(channel,callback)
  if(remoteReads.has(channel)||remoteWrites.has(channel))remoteHandlers.set(channel,callback)
  electronIpc.handle(channel,async(event,...args)=>{
    const url = authorizedWindows.get(event.sender);
    if (!url || !event.senderFrame || event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== url)
      throw Error('Unauthorized IPC request.');
    const run=async()=>{
    if (channel === 'accounts:action' || channel === 'remote:client') return callback(event, ...args);
    const actor = currentAccount();
    if (!actor) throw Error('Sign in to continue.');
    if (!authorizeDesktop(actor, channel, args)) throw Error('You do not have permission for this action.');
    if (actor.role !== 'owner' && ['servers:start', 'servers:restart'].includes(channel)) args[1] = undefined;
    const inventoryAction = channel === 'companion:send-command' && inventoryActions.includes(args[1]);
    const result = await callback(event, ...args);
    if (inventoryAction && result?.ok) {
      await recordServerAction(actor, args[0], 'Inventory ' + args[1].replace('_', ' '), args[2]?.player).catch(() => {
        console.error('Could not save the inventory audit entry.');
      });
    }
    const active = currentAccount();
    if (active?.id !== actor.id || !authorizeDesktop(active, channel, args)) throw Error('Your access changed. Try again.');
    if ((channel === 'servers:get' || channel === 'servers:statuses') && actor.role !== 'owner') {
      return result.filter((entry: {id?: string; serverId?: string}) => serverPermission(active, 'view', entry.id ?? entry.serverId))
        .map((entry: {serverId?: string; onlineNames?: string[]}) => channel === 'servers:statuses' &&
          !serverPermission(active, 'players', entry.serverId) ? { ...entry, onlineNames: undefined } : entry);
    }
    if (channel === 'servers:status' && !serverPermission(active, 'players', args[0])) return { ...result, onlineNames: undefined };
    if (channel === 'companion:get-status') return filterCompanion(active, result);
    if (result?.ok && ['software:install','software:rollback','servers:set-active-jar','repository:install','repository:update','files:add','files:remove','files:rename','worlds:duplicate','worlds:rename','worlds:import','worlds:export','worlds:delete','worlds:switch','backups:create','backups:restore','backups:delete','backups:retain','backups:export','backups:import-archive','backups:archive-settings','files:archive','files:transfer','worlds:seed-config','players:offline-heal','players:last-death-teleport','files:write-text','files:create','files:delete'].includes(channel)) {
      await recordServerAction(actor, args[0], channel.replace(':',' '), channel==='repository:install'?String(result.fileName??args[1]).slice(0,160):channel==='repository:update'?`${result.count??0} updated: ${Array.isArray(args[1])?args[1].join(', ').slice(0,200):''}`:typeof args[1] === 'string' ? args[1].slice(0,160) : undefined).catch(() => console.error('Could not save maintenance audit entry.'));
    }
    if(channel==='backups:create'||channel==='backups:restore'||channel==='software:install'){
      const category=channel.startsWith('backups:')?'backups':'software'
      notify({serverId:args[0],category,message:channel.replace(':',' ')+(result?.ok?' completed':' failed')})
      if(channel==='backups:create'&&result?.ok)operationEvent(args[0],'backup-complete');
    }
    return result
    };
    return channel==='desktop:settings'?run():runDuringNormalOperation(run);
  })
 }
}

ipcMain.handle('accounts:action', (_event, action: unknown, data?: unknown) => accountAction(action, data, loadServers));
ipcMain.handle('remote:host',async(_event,action:unknown,data?:Record<string,unknown>)=>{
 if(action==='state')return hostState();
 return serializeHost(async()=>{
  if(currentAccount()?.role!=='owner')throw Error('Owner account required.');
  if(hostStorageBlocked)throw Error('Saved host data could not be unlocked. Existing data preserved.');
  if(action==='start'){
   if(!privateAddress(data?.address)||!remotePort(data?.port))throw Error('Choose a private interface and valid port.');
   if(remoteHost.state().running)throw Error('Host already running.');
   const next={address:data.address,port:data.port,auto:data.auto!==false,relay:hostPreferences?.relay};
   remoteHost.configureRelay(next.relay);await remoteHost.start(next.address,next.port);try{await saveHostPreferences(next);}catch(e){remoteHost.suspend();throw e;}hostStartupError='';return hostState();
  }
  if(action==='configure'){
   const previous=hostPreferences??{address:'127.0.0.1',port:38443,auto:false};
   if(typeof data?.auto!=='boolean'||typeof data?.relayEnabled!=='boolean')throw Error('Invalid host preferences.');
   const relay=data.relayEnabled?createRegistration(data.relayHost,data.relayPort,previous.relay):undefined;
   // Existing clients keep their relay route. Changing or disabling its endpoint requires an explicit owner decision in the UI.
   const stopped=!remoteHost.state().running;const address=stopped&&privateAddress(data.address)?data.address:previous.address;const port=stopped&&remotePort(data.port)?data.port:previous.port;const next={...previous,address,port,auto:data.auto,relay};await saveHostPreferences(next);remoteHost.configureRelay(relay);hostStartupError='';if(next.auto&&!remoteHost.state().running)await autoHost();return hostState();
  }
  if(action==='stop'){const previous=hostPreferences??{address:'127.0.0.1',port:38443,auto:false};await saveHostPreferences({...previous,auto:false});await remoteHost.stop();hostStartupError='';return hostState();}
  if(action==='pair')return {...hostState(),...remoteHost.pair(data?.name)};
  if(action==='revoke'){await remoteHost.revoke(data?.id);return hostState();}
  throw Error('Unknown host action.');
 });
});
ipcMain.handle('remote:client',async(event,action:unknown,data?:Record<string,unknown>)=>{
 if(action==='state')return {...remoteClient.state(),storageError:clientStorageError||undefined};
 if(action==='connect'){if(clientStorageError)throw Error('Clear the unreadable saved connection before pairing again.');if(!secureAvailable())throw Error('Unlock your system credential store before pairing.');return remoteClient.connect(data?.bundle,data?.name,data?.password,data?.device);}
 if(action==='disconnect'){clientTransfer?.abort();const state=await remoteClient.disconnect();clientStorageError='';return state;}
 if(action==='forget-unreadable'){if(!clientStorageError)throw Error('No unreadable saved connection.');await saveRemote('remote-client-session',null);clientStorageError='';return remoteClient.state();}
 if(action==='transfer-status')return clientProgress;
 if(action==='transfer-cancel'){clientTransfer?.abort();return true;}
 if(action==='transfer'){
  if(clientTransfer)throw Error('A transfer is already active.');const kind=data?.kind,id=data?.id,target=data?.target;
  if(!validKind(kind)||typeof id!=='string'||typeof target!=='string')throw Error('Invalid transfer request.');
  const window=BrowserWindow.fromWebContents(event.sender);if(!window)throw Error('No client window.');const controller=new AbortController();clientTransfer=controller;clientProgress={stage:'Selecting local file',done:0,total:0};
  try{return await runClientTransfer(remoteClient,window,id,kind,target,controller.signal,p=>{clientProgress=p;});}finally{clientTransfer=undefined;clientProgress=null;}
 }
 if(action==='refresh')return remoteClient.refresh();
 if(action==='call'){remoteCall(data?.channel,data?.args);return remoteClient.call(data!.channel as string,data!.args as unknown[]);}
 throw Error('Unknown client action.');
});

type ManagedServer = {
  id: string;
  name: string;
  path: string;
};

type ServerDetection = {
  software: string;
  minecraftVersion: string | null;
  javaInstalled: boolean;
  javaVersion: string | null;
  hasServerProperties: boolean;
  hasEula: boolean;
  jarFiles: string[];
  notes: string[];
};

type LaunchConfig = {
  retryLimit?:number;
  retryDelay?:number;
  jvmArgs?: string;
  minMemoryGb?: number;
  maxMemoryGb?: number;
};

type RuntimeState = {
  state: 'stopped' | 'starting' | 'running' | 'error';
  startedAt: number | null;
  exitCode: number | null;
  error?: string;
};

type RunningProcess = {
  child: ChildProcessWithoutNullStreams;
  server: ManagedServer;
};

const processes = new Map<string, RunningProcess>();
const runtimeStates = new Map<string, RuntimeState>();

const getServersFile = () => path.join(app.getPath('userData'), 'servers.json');

async function loadServers(): Promise<ManagedServer[]> {
  try {
    const content = await fs.readFile(getServersFile(), 'utf8');
    const parsed: unknown = JSON.parse(content);

    if (
      !Array.isArray(parsed) ||
      !parsed.every(
        (item) =>
        item !== null &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.path === 'string',
      )
    ) {
      throw new Error('The saved server list has an invalid format.');
    }

    return parsed as ManagedServer[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw new Error(
      'The saved server list could not be read. Check the DOAL user-data folder.',
      { cause: error },
    );
  }
}

async function saveServers(servers: ManagedServer[]) {
  const target = getServersFile();
  const temporary = `${target}.${randomUUID()}.tmp`;

  await fs.mkdir(path.dirname(target), { recursive: true });

  try {
    await fs.writeFile(temporary, JSON.stringify(servers, null, 2), 'utf8');
    await fs.rename(temporary, target);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

function getServer(serverId: string, servers: ManagedServer[]) {
  if (typeof serverId !== 'string' || !serverId.trim()) {
    throw new Error('Invalid server ID.');
  }

  const server = servers.find((item) => item.id === serverId);

  if (!server) throw new Error('Server not found.');

  return server;
}

const settingsFor = (id: string) => launchStore(app.getPath('userData'), id);
const launching = new Set<string>();
const stopping = new Set<string>();
async function withLaunchLock<T>(serverId: string, action: () => Promise<T>) {
  if (desktop.installingUpdate) throw Error('DOAL is installing an update.');
  if (launching.has(serverId) || installing.has(serverId))
    throw Error('Server operation in progress.');
  launching.add(serverId);
  try {
    return await action();
  } finally {
    launching.delete(serverId);
  }
}
function applyLaunchOptions(saved: LaunchOptions, input: LaunchConfig) {
  const options = {
    retryLimit: input.retryLimit ?? saved.retryLimit ?? 0,
    retryDelay: input.retryDelay ?? saved.retryDelay ?? 30,
    requirements: saved.requirements,
    javaPath: saved.javaPath,
    minMemoryGb: input.minMemoryGb ?? saved.minMemoryGb,
    maxMemoryGb: input.maxMemoryGb ?? saved.maxMemoryGb,
    jvmArgs: input.jvmArgs ?? saved.jvmArgs,
  };
  validateLaunch(options);
  return options;
}

async function detectServer(server: ManagedServer): Promise<ServerDetection> {
  const notes: string[] = [];
  let files: string[] = [];

  try {
    files = await fs.readdir(server.path);
  } catch {
    return {
      software: 'Folder unavailable',
      minecraftVersion: null,
      javaInstalled: false,
      javaVersion: null,
      hasServerProperties: false,
      hasEula: false,
      jarFiles: [],
      notes: ['DOAL could not access this server folder.'],
    };
  }

  const lowerFiles = files.map((file) => file.toLowerCase());
  const jarFiles = files.filter((file) => file.toLowerCase().endsWith('.jar'));

  const active = (await readActiveJarSettings())[server.id];
  const candidates = jarFiles.includes(active) ? [active] : jarFiles;
  const names = candidates.map((name) => name.toLowerCase());
  const hasServerProperties = lowerFiles.includes('server.properties');
  const hasEula = lowerFiles.includes('eula.txt');

  let software = 'Unknown';

  if (
    names.some((file) => file.includes('neoforge') && file.endsWith('.jar'))
  ) {
    software = 'NeoForge';
  } else if (
    names.some((file) => file.includes('forge') && file.endsWith('.jar'))
  ) {
    software = 'Forge';
  } else if (
    names.some((file) => file.includes('fabric') && file.endsWith('.jar'))
  ) {
    software = 'Fabric';
  } else if (
    names.some(
      (file) => /^(?:server-)?paper/.test(file) && file.endsWith('.jar'),
    )
  ) {
    software = 'Paper';
  } else if (names.some((file) => /^(?:server-)?purpur.*\.jar$/.test(file))) {
    software = 'Purpur';
  } else if (
    names.some((file) => file.startsWith('spigot') && file.endsWith('.jar'))
  ) {
    software = 'Spigot';
  } else if (
    names.some((file) => file.startsWith('server-vanilla-')) ||
    names.includes('server.jar') ||
    names.some((file) => /^minecraft_server.*\.jar$/.test(file))
  ) {
    software = 'Vanilla (likely)';
  }

  let minecraftVersion: string | null = null;

  const versionPatterns = [
    /^(?:server-)?(?:vanilla|purpur|fabric)-(\d+\.\d+(?:\.\d+)?)/i,
    /fabric-server-mc[.-](\d+\.\d+(?:\.\d+)?)/i,
    /paper[-_](\d+\.\d+(?:\.\d+)?)/i,
    /spigot[-_](\d+\.\d+(?:\.\d+)?)/i,
    /minecraft_server[.-](\d+\.\d+(?:\.\d+)?)/i,
    /forge[-_](\d+\.\d+(?:\.\d+)?)/i,
  ];

  for (const file of candidates) {
    for (const pattern of versionPatterns) {
      const match = file.match(pattern);

      if (match) {
        minecraftVersion = match[1];
        break;
      }
    }

    if (minecraftVersion) break;
  }

  try {
    const logPath = await resolveDOALFilePath(server.path, 'logs/latest.log');
    const handle = await fs.open(logPath, 'r');
    const data = Buffer.alloc(20000);
    try {
      await handle.read(data, 0, data.length, 0);
    } finally {
      await handle.close();
    }
    const log = data.toString('utf8');
    const match = log
      .slice(0, 20000)
      .match(/Starting minecraft server version ([\d.]+)/i);

    if (match && !minecraftVersion && !active) minecraftVersion = match[1];
  } catch {
    // A log file is optional.
  }

  const neo=candidates.find(n=>/^neoforge-\d+\.\d+\.\d+-installer\.jar$/i.test(n));
  if(neo){try{minecraftVersion=loaderMinecraft('neoforge',neo.slice(9,-14))}catch{minecraftVersion=null;}}
  const java = await probeJava((await settingsFor(server.id).read()).javaPath);

  if (!jarFiles.length)
    notes.push('No server JAR files were found in the root folder.');
  if (software === 'Unknown')
    notes.push('Server software could not be identified.');
  if (!minecraftVersion)
    notes.push('Minecraft version could not be identified automatically.');
  if (!hasServerProperties) notes.push('server.properties was not found.');
  if (!java.installed)
    notes.push('Java was not detected. Install Java or add it to PATH.');

  return {
    software,
    minecraftVersion,
    javaInstalled: java.installed,
    javaVersion: java.version,
    hasServerProperties,
    hasEula,
    jarFiles,
    notes,
  };
}

const consolePlayers = new Map<string, Map<string,string>>();
function getRuntimeStatus(serverId: string) {
  const runtime = runtimeStates.get(serverId) ?? {
    state: 'stopped' as const,
    startedAt: null,
    exitCode: null,
  };

  return {
    serverId,
    state: runtime.state,
    onlineNames: runtime.state === "running" ? [...(consolePlayers.get(serverId)?.values() ?? [])] : [],
    uptimeSeconds:
      runtime.startedAt && runtime.state === 'running'
        ? Math.floor((Date.now() - runtime.startedAt) / 1000)
        : 0,
    exitCode: runtime.exitCode,
    error: runtime.error ?? null,
  };
}

function broadcast<T extends {serverId: string; players?: unknown[]}>(channel: string, data: T) {
  const account = currentAccount();
  const permission = channel==='automation:event'&&['alert','recovery'].includes((data as T&{category?:string}).category??'')?'monitor-read'
    : channel === 'servers:console-output' ? 'console-read'
    : channel === 'companion:player-event' ? 'players'
      : channel === 'companion:pov-frame' ? 'owner' : 'view';
  if (!account || !serverPermission(account, permission, data.serverId)) return;
  const payload = channel === 'companion:status-changed' ? filterCompanion(account, data)
    : channel === 'servers:status-changed' && !serverPermission(account, 'players', data.serverId)
      ? { ...data, onlineNames: undefined } : data;
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && authorizedWindows.get(window.webContents) === window.webContents.getURL()) {
      window.webContents.send(channel, payload);
    }
  }
}

const lastLifecycle = new Map<string,string>();
function broadcastStatus(serverId: string) {
  const status=getRuntimeStatus(serverId)
  broadcast('servers:status-changed',status);
  notify({serverId,category:'lifecycle',message:status.error??('Server '+status.state)})
  const previous=lastLifecycle.get(serverId);lastLifecycle.set(serverId,status.state);
  if(previous!==status.state&&(status.state==='running'||status.state==='stopped'))operationEvent(serverId,status.state==='running'?'started':'stopped');
}


// ========== PERSISTENT PLAYER HISTORY ==========

type DOALPlayerProfile = {
  uuid: string | null;
  name: string;
  firstSeen: number;
  lastSeen: number;
  totalPlaytimeMs: number;
  notes: string;
  sessions: Array<{
    joinedAt: number;
    leftAt: number | null;
    durationMs: number;
  }>;
};

type DOALPlayerStore = {
  players: Record<string, DOALPlayerProfile>;
};

const playerLogBuffers = new Map<string, string>();
const playerHistoryQueues = new Map<string, Promise<void>>();
function trackPlayerWrite(id:string, next:Promise<void>) {
  playerHistoryQueues.set(id,next);
  const release=()=>{if(playerHistoryQueues.get(id)===next)playerHistoryQueues.delete(id)};
  void next.then(release,release);
}

async function loadPlayerStore(serverId: string): Promise<DOALPlayerStore> {
  const directory = path.join(app.getPath('userData'), 'player-history');
  await fs.mkdir(directory, { recursive: true });

  const file = path.join(directory, `${serverId}.json`);

  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8')) as {
      players?: unknown;
    };

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      !parsed.players ||
      typeof parsed.players !== 'object' ||
      Array.isArray(parsed.players)
    ) {
      throw new Error('The saved player history has an invalid format.');
    }

    return {players:Object.assign(Object.create(null),parsed.players)};
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { players: Object.create(null) };
    }
    throw error;
  }
}

async function savePlayerStore(
  serverId: string,
  store: DOALPlayerStore,
): Promise<void> {
  const directory = path.join(app.getPath('userData'), 'player-history');
  await fs.mkdir(directory, { recursive: true });

  const target = path.join(directory, `${serverId}.json`);
  const temporary = `${target}.${randomUUID()}.tmp`;

  await fs.writeFile(temporary, JSON.stringify(store, null, 2), 'utf8');
  await fs.rename(temporary, target);
}

async function findPlayerUuid(
  serverPath: string,
  playerName: string,
): Promise<string | null> {
  try {
    const raw = await fs.readFile(
      await resolveDOALFilePath(serverPath,'usercache.json'),
      'utf8',
    );
    const entries = JSON.parse(raw);

    if (!Array.isArray(entries)) return null;

    const player = entries.find(
      (entry: { name?: unknown }) =>
        typeof entry.name === 'string' &&
        entry.name.toLowerCase() === playerName.toLowerCase(),
    );

    return typeof player?.uuid === 'string' ? player.uuid : null;
  } catch {
    return null;
  }
}

function closePlayerSessions(id:string){
  playerLogBuffers.delete(id)
  const end=Date.now()
  const next=(playerHistoryQueues.get(id)??Promise.resolve()).catch(()=>{}).then(async()=>{
    const store=await loadPlayerStore(id)
    let changed=false
    for(const profile of Object.values(store.players)){
      for(const session of profile.sessions){
        if(session.leftAt!==null)continue
        session.leftAt=Math.max(end,session.joinedAt)
        session.durationMs=session.leftAt-session.joinedAt
        profile.totalPlaytimeMs+=session.durationMs
        profile.lastSeen=session.leftAt
        changed=true
      }
    }
    if(changed)await savePlayerStore(id,store)
  })
  trackPlayerWrite(id,next)
  void next.catch(()=>sendConsole(id,'system','Could not finalize player sessions.'))
}
async function recordPlayerEvent(
  serverId: string,
  serverPath: string,
  playerName: string,
  joined: boolean,
): Promise<void> {
  notify({serverId,category:'players',message:playerName+(joined?' joined':' left')})
  operationEvent(serverId,joined?'player-joined':'player-left');
  const previous = playerHistoryQueues.get(serverId) ?? Promise.resolve();

  const next = previous.catch(() => undefined).then(async () => {
    const now = Date.now();
    const uuid = await findPlayerUuid(serverPath, playerName);
    const store = await loadPlayerStore(serverId);
    const fallback=playerName.toLowerCase();
    if(uuid&&store.players[fallback]&&!store.players[uuid]){
      store.players[uuid]=store.players[fallback];delete store.players[fallback]
    }
    const key=uuid??Object.keys(store.players).find(k=>store.players[k].name.toLowerCase()===fallback)??fallback;

    let profile = store.players[key];

    if (!profile) {
      profile = {
        uuid,
        name: playerName,
        firstSeen: now,
        lastSeen: now,
        totalPlaytimeMs: 0,
        notes: '',
        sessions: [],
      };
      store.players[key] = profile;
    }

    profile.name = playerName;
    profile.uuid = uuid ?? profile.uuid;
    profile.lastSeen = now;

    if (joined) {
      const activeSession = profile.sessions.find(
        (session) => session.leftAt === null,
      );

      if (!activeSession) {
        profile.sessions.push({
          joinedAt: now,
          leftAt: null,
          durationMs: 0,
        });
      }
    } else {
      const activeSession = [...profile.sessions]
        .reverse()
        .find((session) => session.leftAt === null);

      if (activeSession) {
        activeSession.leftAt = now;
        activeSession.durationMs = Math.max(0, now - activeSession.joinedAt);
        profile.totalPlaytimeMs += activeSession.durationMs;
      }
    }

    if (profile.sessions.length > 200) {
      profile.sessions = profile.sessions.slice(-200);
    }

    await savePlayerStore(serverId, store);
  });

  trackPlayerWrite(serverId, next);
  await next;
}

function processPlayerLogChunk(
  serverId: string,
  serverPath: string,
  chunk: string,
): void {
  const combined = (playerLogBuffers.get(serverId) ?? '') + chunk.replace(/System chat: /g, '');
  const lines = combined.split(/\r?\n/);
  playerLogBuffers.set(serverId, lines.pop()?.slice(-8192) ?? '');

  for (const line of lines) {
    const event = line.match(/\]:\s+([a-zA-Z0-9_]{1,16}) (joined|left) the game\s*$/i);
    const list = line.match(/\]:\s+There are (\d+) of a max of \d+ players online:\s*(.*)$/i);
    const names = consolePlayers.get(serverId) ?? new Map<string,string>();
    consolePlayers.set(serverId,names);
    const change = (name:string, joined:boolean) => {
      const key=name.toLowerCase();
      if(names.has(key)===joined)return;
      if(joined)names.set(key,name);else names.delete(key);
      void recordPlayerEvent(serverId,serverPath,name,joined).catch(error=>sendConsole(serverId,'system',`Player history could not be saved: ${String(error)}`));
    };
    if(event)change(event[1],event[2].toLowerCase()==='joined');
    if(list){
      const next=list[2].split(',').map(n=>n.trim()).filter(n=>/^[a-zA-Z0-9_]{1,16}$/.test(n));
      if(next.length===Number(list[1])){
        const keys=new Set(next.map(n=>n.toLowerCase()));
        for(const name of [...names.values()])if(!keys.has(name.toLowerCase()))change(name,false);
        for(const name of next)change(name,true);
      }
    }

  }
}

// DOAL_PLAYER_MODERATION_V1
type DOALModerationRecord = {
  id: string;
  playerName: string;
  action: string;
  reason: string;
  timestamp: number;
};

const moderationDirectory = path.join(
  app.getPath('userData'),
  'player-moderation',
);

async function readModerationHistory(serverId: string): Promise<DOALModerationRecord[]> {
  await fs.mkdir(moderationDirectory, { recursive: true });
  const file = path.join(moderationDirectory, `${serverId}.json`);
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeModerationHistory(
  serverId: string,
  records: DOALModerationRecord[],
) {
  await fs.mkdir(moderationDirectory, { recursive: true });
  const file = path.join(moderationDirectory, `${serverId}.json`);
  const temporary = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(records.slice(-5000), null, 2));
  await fs.rename(temporary, file);
}

function minecraftDate(date:Date){
  return date.toISOString().slice(0,19).replace('T',' ')+' +0000'
}
async function updatePlayerListFile(
  server: ManagedServer,
  filename: string,
  playerName: string,
  uuid: string,
  action: 'add' | 'remove',
  reason = '',
  expires='forever',
) {
  const file=await resolveDOALFilePath(server.path,filename);
  let entries: Array<Record<string, unknown>> = [];

  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    if(!Array.isArray(parsed)||parsed.some(v=>!v||typeof v!=='object'||Array.isArray(v)))throw Error('Invalid player list. Original preserved.');
    entries=parsed;
    await fs.copyFile(file,file+'.backup-'+randomUUID(),fs.constants.COPYFILE_EXCL);
  } catch(error){
    if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;
  }

  const normalized = playerName.toLowerCase();
  entries = entries.filter(
    (entry) =>
      String(entry.name ?? '').toLowerCase() !== normalized &&
      (!uuid || String(entry.uuid ?? '').toLowerCase() !== uuid.toLowerCase()),
  );

  if (action === 'add') {
    const entry: Record<string, unknown> = {
      uuid,
      name: playerName,
    };

    if (filename === 'banned-players.json') {
      entry.created = minecraftDate(new Date());
      entry.source = 'DOAL Server Management';
      entry.expires = expires;
      entry.reason = reason || 'No reason provided';
    }

    if(filename==='ops.json'){entry.level=4;entry.bypassesPlayerLimit=false}
    entries.push(entry);
  }
  if(launching.has(server.id)||processes.has(server.id))throw Error('Stop the server before editing player lists.');

  const temporary = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(entries, null, 2));
  await fs.rename(temporary, file);
}

ipcMain.handle(
  'players:moderation-history',
  async (_event, serverId: string) => {
    getServer(serverId, await loadServers());
    return readModerationHistory(serverId);
  },
);

ipcMain.handle(
  'players:moderate',
  async (
    _event,
    serverId: string,
    playerName: string,
    action: string,
    reason = '',
  ) => {
    try {
      const server = getServer(serverId, await loadServers());

      if (
        typeof playerName !== 'string' ||
        !/^[a-zA-Z0-9_]{1,16}$/.test(playerName)
      ) {
        throw new Error('Enter a valid Minecraft player name.');
      }

      const allowedActions = [
        'kick',
        'ban',
        'unban',
        'op',
        'deop',
        'whitelist-add',
        'whitelist-remove',
      ];

      if (!allowedActions.includes(action)) {
        throw new Error('Unsupported moderation action.');
      }

      const safeReason =
        typeof reason === 'string'
          ? reason.replace(/[\r\n\0-\x1f\x7f]/g, ' ').trim().slice(0, 300)
          : '';

      const running = processes.get(serverId);
      const isRunning =
        !!running && runtimeStates.get(serverId)?.state === 'running';

      if (action === 'kick' && !isRunning) {
        throw new Error('The server must be running to kick a player.');
      }

      const commands: Record<string, string> = {
        kick: `kick ${playerName}${safeReason ? ` ${safeReason}` : ''}`,
        ban: `ban ${playerName}${safeReason ? ` ${safeReason}` : ''}`,
        unban: `pardon ${playerName}`,
        op: `op ${playerName}`,
        deop: `deop ${playerName}`,
        'whitelist-add': `whitelist add ${playerName}`,
        'whitelist-remove': `whitelist remove ${playerName}`,
      };

      if (isRunning) {
        running!.child.stdin.write(`${commands[action]}\n`);
      } else {
        if (action === 'kick') {
          throw new Error('The server must be running to kick a player.');
        }

        const uuid = await findPlayerUuid(server.path, playerName);
        if (!uuid) {
          throw new Error(
            'Could not find this player UUID. The player must have joined this server before.',
          );
        }

        const fileActions: Record<
          string,
          { file: string; operation: 'add' | 'remove' }
        > = {
          ban: { file: 'banned-players.json', operation: 'add' },
          unban: { file: 'banned-players.json', operation: 'remove' },
          op: { file: 'ops.json', operation: 'add' },
          deop: { file: 'ops.json', operation: 'remove' },
          'whitelist-add': { file: 'whitelist.json', operation: 'add' },
          'whitelist-remove': {
            file: 'whitelist.json',
            operation: 'remove',
          },
        };

        const fileAction = fileActions[action];
        await updatePlayerListFile(
          server,
          fileAction.file,
          playerName,
          uuid,
          fileAction.operation,
          safeReason,
        );
      }

      const records = await readModerationHistory(serverId);
      records.push({
        id: randomUUID(),
        playerName,
        action,
        reason: safeReason,
        timestamp: Date.now(),
      });
      await writeModerationHistory(serverId, records);

      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);

// DOAL_PLAYER_PROFILE_STATS_V1
type DOALPlayerDetails = {
  name: string;
  uuid: string;
  saved?:Awaited<ReturnType<typeof readPlayerMetadata>>;
  stats: Record<string, Record<string, number>>;
  totals: {
    categories: number;
    trackedStatistics: number;
    recordedValues: number;
  };
  advancements: {
    completed: number;
    total: number;
    entries: string[];
  };
  dataAvailable: {
    statistics: boolean;
    advancements: boolean;
  };
};

async function readDOALPlayerJson(
  filePath: string,
): Promise<Record<string, unknown> | null> {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile() || stat.size > 20 * 1024 * 1024) return null;

    const parsed: unknown = JSON.parse(await fs.readFile(filePath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }

    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

ipcMain.handle(
  'players:details',
  async (_event, serverId: string, playerName: string) => {
    const server = getServer(serverId, await loadServers());

    if (
      typeof playerName !== 'string' ||
      !/^[a-zA-Z0-9_]{1,16}$/.test(playerName)
    ) {
      throw new Error('Enter a valid Minecraft player name.');
    }

    const uuid = await findPlayerUuid(server.path, playerName);

    if (!uuid || !/^[a-f0-9-]{32,36}$/i.test(uuid)) {
      throw new Error(
        'Player UUID not found. This player must have joined the server first.',
      );
    }

    let worldName = 'world';

    try {
      const properties = await fs.readFile(
        path.join(server.path, 'server.properties'),
        'utf8',
      );

      const match = properties.match(
        /^\s*level-name\s*=\s*(.*?)\s*$/m,
      );

      if (match?.[1]) worldName = match[1].trim();
    } catch {
      // Use the default world folder when properties are unavailable.
    }

    if (
      !worldName ||
      worldName === '.' ||
      worldName === '..' ||
      path.isAbsolute(worldName) ||
      worldName.includes('/') ||
      worldName.includes('\\')
    ) {
      throw new Error('The configured world folder name is invalid.');
    }

    const worldPath = path.resolve(server.path, worldName);
    const serverRoot = path.resolve(server.path) + path.sep;

    if (!worldPath.startsWith(serverRoot)) {
      throw new Error('Invalid world folder path.');
    }

    const statisticsPath = path.join(worldPath, 'stats', `${uuid}.json`);
    const advancementsPath = path.join(
      worldPath,
      'advancements',
      `${uuid}.json`,
    );

    await resolveDOALFilePath(server.path,path.relative(server.path,statisticsPath))
    await resolveDOALFilePath(server.path,path.relative(server.path,advancementsPath))
    const statisticsData = await readDOALPlayerJson(statisticsPath);
    const advancementsData = await readDOALPlayerJson(advancementsPath);

    const rawStats = statisticsData?.stats;
    const stats = sanitizeStatistics(rawStats);

    let trackedStatistics = 0;
    let recordedValues = 0;

    for (const category of Object.values(stats)) {
      if (!category || typeof category !== 'object') continue;

      for (const value of Object.values(category)) {
        if (typeof value === 'number' && Number.isFinite(value)) {
          trackedStatistics++;
          recordedValues += value;
        }
      }
    }

    const advancementEntries: string[] = [];
    let completedAdvancements = 0;

    if (advancementsData) {
      for (const [key, value] of Object.entries(advancementsData)) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          continue;
        }

        const advancement = value as Record<string, unknown>;

        if (advancement.done === true) {
          completedAdvancements++;
          advancementEntries.push(key);
        }
      }
    }

    const details: DOALPlayerDetails = {
      name: playerName,
      uuid,
      saved:await readPlayerMetadata(await resolveDOALFilePath(server.path,path.relative(server.path,path.join(worldPath,'playerdata',uuid+'.dat')))).catch(()=>undefined),
      stats,
      totals: {
        categories: Object.keys(stats).length,
        trackedStatistics,
        recordedValues,
      },
      advancements: {
        completed: completedAdvancements,
        total: advancementsData ? Object.keys(advancementsData).length : 0,
        entries: advancementEntries,
      },
      dataAvailable: {
        statistics: statisticsData !== null,
        advancements: advancementsData !== null,
      },
    };

    return { ok: true, details };
  },
);
async function savedPlayerFile(server:ManagedServer,name:string){
 if(typeof name!=='string'||!/^[a-zA-Z0-9_]{1,16}$/.test(name))throw Error('Invalid player name.');const uuid=await findPlayerUuid(server.path,name);if(!uuid||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(uuid))throw Error('Known player UUID required.');
 const world=validateWorldName(await getActiveWorldName(server.path));return resolveDOALFilePath(server.path,path.join(world,'playerdata',uuid+'.dat'));
}
storageAction('players:offline-heal',async(_event,id:string,name:string)=>{
 const server=getServer(id,await loadServers());if(Date.now()-(companionStates.get(id)?.lastSeen??0)<15000)throw Error('Stop the connected server before editing player data.');const file=await savedPlayerFile(server,name);const stat=await fs.lstat(file);if(!stat.isFile()||stat.size>16*1024*1024)throw Error('Unsupported player data.');const original=await fs.readFile(file);const healed=healPlayerData(original);
 const backup=await storage.snapshot(server.path,{name:'Before offline player healing',description:name});const tmp=file+'.'+randomUUID()+'.tmp';try{await fs.writeFile(tmp,healed.bytes,{flag:'wx'});if(!(await fs.readFile(file)).equals(original))throw Error('Player data changed; no edits made.');await fs.rename(tmp,file);}finally{await fs.rm(tmp,{force:true});}return {ok:true,backup:backup.name,before:healed.before,after:healed.after};
});
ipcMain.handle('players:last-death-teleport',async(_event,id:string,name:string)=>{
 const principal=captureAccountSession();const server=getServer(id,await loadServers());const running=processes.get(id);if(!running||runtimeStates.get(id)?.state!=='running'||!running.child.stdin.writable)throw Error('Server must be running.');
 const file=await savedPlayerFile(server,name);const data=await readPlayerMetadata(file);const death=data.lastDeath;if(!death)throw Error('No supported saved death location.');const names=getRuntimeStatus(id).onlineNames??[];const live=companionStates.get(id);const online=names.some(n=>n.toLowerCase()===name.toLowerCase())||(Date.now()-(live?.lastSeen??0)<15000&&live?.players?.some(p=>p.name.toLowerCase()===name.toLowerCase()));if(!online)throw Error('Player must be online.');
 const actor=principal();if(!actor||!authorizeDesktop(actor,'players:last-death-teleport',[id,name])||processes.get(id)!==running)throw Error('Permission changed.');
 await new Promise<void>((resolve,reject)=>running.child.stdin.write(`execute in ${death.dimension} run tp ${name} ${death.x} ${death.y} ${death.z}\n`,error=>error?reject(error):resolve()));return {ok:true};
});
// END DOAL_PLAYER_PROFILE_STATS_V1

// DOAL_TEMP_BANS_V1
ipcMain.handle(
  'players:ban-list',
  async (_event, serverId: string) => {
    const server = getServer(serverId, await loadServers());
    const file = await resolveDOALFilePath(server.path, 'banned-players.json');

    try {
      const parsed: unknown = JSON.parse(await fs.readFile(file, 'utf8'));
      if (!Array.isArray(parsed)) return { ok: true, bans: [] };

      const bans = parsed
        .filter(
          (entry): entry is Record<string, unknown> =>
            !!entry && typeof entry === 'object' && !Array.isArray(entry),
        )
        .map((entry) => ({
          uuid: String(entry.uuid ?? ''),
          name: String(entry.name ?? 'Unknown'),
          created: String(entry.created ?? ''),
          expires: String(entry.expires ?? 'forever'),
          reason: String(entry.reason ?? ''),
          expired:
            entry.expires !== 'forever' &&
            typeof entry.expires === 'string' &&
            Number.isFinite(Date.parse(entry.expires)) &&
            Date.parse(entry.expires) <= Date.now(),
        }));

      return { ok: true, bans };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return { ok: true, bans: [] };
      }
      throw error;
    }
  },
);

ipcMain.handle(
  'players:temp-ban',
  async (
    _event,
    serverId: string,
    playerName: string,
    durationMinutes: number,
    reason = '',
  ) => {
    try {
      const server = getServer(serverId, await loadServers());

      if (
        typeof playerName !== 'string' ||
        !/^[a-zA-Z0-9_]{1,16}$/.test(playerName)
      ) {
        throw new Error('Enter a valid Minecraft player name.');
      }

      if (
        !Number.isInteger(durationMinutes) ||
        durationMinutes < 1 ||
        durationMinutes > 525600
      ) {
        throw new Error('Ban duration must be between 1 minute and 365 days.');
      }

      const running = processes.get(serverId);
      if (running && runtimeStates.get(serverId)?.state === 'running') {
        throw new Error(
          'Stop the server before applying a temporary ban. This ensures the expiry is saved correctly.',
        );
      }

      const uuid = await findPlayerUuid(server.path, playerName);
      if (!uuid) {
        throw new Error('Could not find this player UUID. They must have joined before.');
      }

      const safeReason =
        typeof reason === 'string'
          ? reason.replace(/[\r\n\0-\x1f\x7f]/g, ' ').trim().slice(0, 300)
          : '';

      const expiresAt=new Date(Date.now()+durationMinutes*60000).toISOString()
      await updatePlayerListFile(server,'banned-players.json',playerName,uuid,'add',safeReason||'Temporary ban',minecraftDate(new Date(expiresAt)))
      const records = await readModerationHistory(serverId);
      records.push({
        id: randomUUID(),
        playerName,
        action: 'temp-ban',
        reason: safeReason || 'Temporary ban',
        timestamp: Date.now(),
      });
      await writeModerationHistory(serverId, records);

      return { ok: true, expiresAt };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);
// END DOAL_TEMP_BANS_V1

// DOAL_PLAYER_ACCESS_CENTER_V1
type DOALPlayerAccessEntry = {
  uuid: string;
  name: string;
  created?: string;
  expires?: string;
  reason?: string;
};

async function readDOALAccessFile(
  serverPath: string,
  filename: string,
): Promise<DOALPlayerAccessEntry[]> {
  const file = path.join(serverPath, filename);

  try {
    const parsed: unknown = JSON.parse(await fs.readFile(file, 'utf8'));

    if (!Array.isArray(parsed)) {
      throw new Error(`${filename} contains invalid JSON data.`);
    }

    return parsed
      .filter(
        (entry): entry is Record<string, unknown> =>
          !!entry && typeof entry === 'object' && !Array.isArray(entry),
      )
      .map((entry) => ({
        uuid: String(entry.uuid ?? ''),
        name: String(entry.name ?? 'Unknown'),
        ...(entry.created !== undefined
          ? { created: String(entry.created) }
          : {}),
        ...(entry.expires !== undefined
          ? { expires: String(entry.expires) }
          : {}),
        ...(entry.reason !== undefined
          ? { reason: String(entry.reason) }
          : {}),
      }));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

ipcMain.handle(
  'players:access-lists',
  async (_event, serverId: string) => {
    const server = getServer(serverId, await loadServers());

    const [operators, whitelist, bans] = await Promise.all([
      readDOALAccessFile(server.path, 'ops.json'),
      readDOALAccessFile(server.path, 'whitelist.json'),
      readDOALAccessFile(server.path, 'banned-players.json'),
    ]);

    let whitelistEnabled = false;

    try {
      const properties = await fs.readFile(
        path.join(server.path, 'server.properties'),
        'utf8',
      );
      const match = properties.match(/^\s*white-list\s*=\s*(.*?)\s*$/m);
      if (match) whitelistEnabled = match[1].trim().toLowerCase() === 'true';
    } catch {
      // Preserve the default if server.properties is unavailable.
    }

    return {
      ok: true,
      operators,
      whitelist,
      bans,
      whitelistEnabled,
    };
  },
);

ipcMain.handle(
  'players:access-update',
  async (
    _event,
    serverId: string,
    playerName: string,
    action: string,
  ) => {
    try {
      const server = getServer(serverId, await loadServers());

      if (
        typeof playerName !== 'string' ||
        !/^[a-zA-Z0-9_]{1,16}$/.test(playerName)
      ) {
        throw new Error('Enter a valid Minecraft player name.');
      }

      const running = processes.get(serverId);
      if (running && runtimeStates.get(serverId)?.state === 'running') {
        throw new Error(
          'Stop the server before changing access lists.',
        );
      }

      const actions: Record<
        string,
        { file: string; operation: 'add' | 'remove' }
      > = {
        op: { file: 'ops.json', operation: 'add' },
        deop: { file: 'ops.json', operation: 'remove' },
        whitelist: { file: 'whitelist.json', operation: 'add' },
        unwhitelist: { file: 'whitelist.json', operation: 'remove' },
        ban: { file: 'banned-players.json', operation: 'add' },
        unban: { file: 'banned-players.json', operation: 'remove' },
      };

      const selected = Object.hasOwn(actions, action) ? actions[action] : undefined;
      if (!selected) throw new Error('Unsupported access-list action.');

      const uuid = (await findPlayerUuid(server.path, playerName)) ?? '';

      if (selected.operation === 'add' && !uuid) {
        throw new Error(
          'Player UUID not found. They must have joined this server first.',
        );
      }

      await updatePlayerListFile(
        server,
        selected.file,
        playerName,
        uuid,
        selected.operation,
        action === 'ban' ? 'Banned through DOAL' : '',
      );

      const records = await readModerationHistory(serverId);
      records.push({
        id: randomUUID(),
        playerName,
        action: `access-${action}`,
        reason: '',
        timestamp: Date.now(),
      });
      await writeModerationHistory(serverId, records);

      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);
// END DOAL_PLAYER_ACCESS_CENTER_V1

// DOAL_PLAYER_ACTIVITY_ANALYTICS_V1

function getDOALSessionDuration(session: {
  joinedAt: number;
  leftAt: number | null;
  durationMs: number;
}) {
  const start = session.joinedAt;
  if (!Number.isFinite(start)) return 0;

  const end = session.leftAt ?? Date.now();
  if (!Number.isFinite(end)) return 0;

  return Math.max(0, session.durationMs || end - start);
}

ipcMain.handle(
  'players:search',
  async (_event, serverId: string, query = '') => {
    getServer(serverId, await loadServers());

    if (typeof query !== 'string' || query.length > 100) {
      throw new Error('Invalid player search.');
    }

    const store = await loadPlayerStore(serverId);
    const normalized = query.trim().toLowerCase();

    const players = Object.values(store.players)
      .filter((player) =>
        !normalized ||
        player.name.toLowerCase().includes(normalized) ||
        (player.uuid ?? '').toLowerCase().includes(normalized) ||
        player.notes.toLowerCase().includes(normalized)
      )
      .sort((a, b) => b.lastSeen - a.lastSeen);

    return { ok: true, players, total: players.length };
  },
);

ipcMain.handle(
  'players:activity',
  async (
    _event,
    serverId: string,
    options: {
      query?: string;
      limit?: number;
      offset?: number;
    } = {},
  ) => {
    getServer(serverId, await loadServers());

    const query =
      typeof options?.query === 'string'
        ? options.query.trim().toLowerCase()
        : '';

    const limit = Math.min(
      200,
      Math.max(1, Number.isInteger(options?.limit) ? options.limit! : 50),
    );

    const offset = Math.max(
      0,
      Number.isInteger(options?.offset) ? options.offset! : 0,
    );

    const store = await loadPlayerStore(serverId);

    const activity = Object.values(store.players).flatMap((player) =>
      player.sessions.map((session) => ({
        playerName: player.name,
        uuid: player.uuid,
        joinedAt: session.joinedAt,
        leftAt: session.leftAt,
        durationMs: getDOALSessionDuration(session),
        active: session.leftAt === null,
      })),
    );

    const filtered = activity
      .filter((item) =>
        !query ||
        item.playerName.toLowerCase().includes(query) ||
        (item.uuid ?? '').toLowerCase().includes(query)
      )
      .sort(
        (a, b) =>
          b.joinedAt - a.joinedAt,
      );

    return {
      ok: true,
      total: filtered.length,
      offset,
      limit,
      activity: filtered.slice(offset, offset + limit),
    };
  },
);

async function playerSnapshot(serverId: string) {
    getServer(serverId, await loadServers());
    await playerHistoryQueues.get(serverId)?.catch(()=>{});

    const store = await loadPlayerStore(serverId);
    const players = Object.values(store.players).sort((a,b) => b.lastSeen - a.lastSeen);
    const now = Date.now();

    let totalSessions = 0;
    let totalPlaytimeMs = 0;
    let activeSessions = 0;
    let sessionsToday = 0;

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const rankings = players.map((player) => {
      const sessions = Array.isArray(player.sessions)
        ? player.sessions
        : [];

      let sessionMs = 0;
      let playerPlaytime = Math.max(0, player.totalPlaytimeMs || 0);

      for (const session of sessions) {
        const duration = getDOALSessionDuration(session);
        sessionMs += duration;
        if (session.leftAt === null) playerPlaytime += duration;
        totalSessions++;

        if (!session.leftAt) activeSessions++;

        const joined = session.joinedAt;
        if (Number.isFinite(joined) && joined >= todayStart.getTime()) {
          sessionsToday++;
        }
      }

      totalPlaytimeMs += playerPlaytime;
      return {
        name: player.name,
        uuid: player.uuid,
        firstSeen: player.firstSeen,
        lastSeen: player.lastSeen,
        totalPlaytimeMs: playerPlaytime,
        sessions: sessions.length,
        averageSessionMs:
          sessions.length > 0 ? Math.round(sessionMs / sessions.length) : 0,
      };
    });

    rankings.sort((a, b) => b.totalPlaytimeMs - a.totalPlaytimeMs);

    const recentPlayers = players
      .slice(0, 10)
      .map((player) => ({
        name: player.name,
        uuid: player.uuid,
        lastSeen: player.lastSeen,
        totalPlaytimeMs: player.totalPlaytimeMs,
      }));

    const metrics = {
      ok: true,
      generatedAt: now,
      summary: {
        totalPlayers: players.length,
        totalSessions,
        activeSessions,
        sessionsToday,
        totalPlaytimeMs,
        averagePlaytimeMs:
          players.length > 0
            ? Math.round(totalPlaytimeMs / players.length)
            : 0,
      },
      topPlayers: rankings.slice(0, 10),
      recentPlayers,
    };
    return {players, metrics};
}
ipcMain.handle('players:directory', (_event, id: string) => playerSnapshot(id));
ipcMain.handle('players:analytics', async (_event, id: string) => (await playerSnapshot(id)).metrics);

// END DOAL_PLAYER_ACTIVITY_ANALYTICS_V1



// END DOAL_PLAYER_MODERATION_V1

ipcMain.handle('players:history', async (_event, serverId: string) => {
  getServer(serverId, await loadServers());
  await playerHistoryQueues.get(serverId)?.catch(() => {});
  const store = await loadPlayerStore(serverId);

  return Object.values(store.players).sort(
    (a, b) => b.lastSeen - a.lastSeen,
  );
});

ipcMain.handle(
  'players:notes',
  async (_event, serverId: string, playerKey: string, notes: string) => {
    try {
      getServer(serverId, await loadServers());

      if (
        typeof playerKey !== 'string' ||
        !playerKey ||
        playerKey.length > 64
      ) {
        throw new Error('Invalid player identifier.');
      }

      if (typeof notes !== 'string' || notes.length > 2000) {
        throw new Error('Notes must be 2,000 characters or fewer.');
      }

      const previous = playerHistoryQueues.get(serverId) ?? Promise.resolve();

      const next = previous.catch(()=>{}).then(async () => {
        const store = await loadPlayerStore(serverId);
        const profile = store.players[playerKey];

        if (!profile) throw new Error('Player profile not found.');

        profile.notes = notes;
        await savePlayerStore(serverId, store);
      });

      trackPlayerWrite(serverId, next);
      await next;

      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);

// Coalesce synchronous stdout bursts, keeping queues bounded per server.
const pendingConsole = new Map<string,{viewer:string; lines:ServerConsoleEvent[]; chars:number}>();
function flushConsole(serverId:string){
  const batch=pendingConsole.get(serverId);
  if(!batch)return;
  pendingConsole.delete(serverId);
  if(batch.viewer===currentAccount()?.id) broadcast('servers:console-output',{serverId,lines:batch.lines});
}
function sendConsole(
  serverId: string,
  stream: 'stdout' | 'stderr' | 'system',
  text: string,
) {
  bufferRemoteConsole(serverId,stream,text);
  const account=currentAccount();
  if(!account || !serverPermission(account,'console-read',serverId))return;
  let batch=pendingConsole.get(serverId);
  if(!batch||batch.viewer!==account.id){
    batch={viewer:account.id,lines:[],chars:0};
    pendingConsole.set(serverId,batch);
    const pending=batch;
    setImmediate(()=>{if(pendingConsole.get(serverId)===pending)flushConsole(serverId)});
  }
  batch.lines.push({serverId,stream,text,timestamp:Date.now()});
  batch.chars+=text.length;
  if(batch.lines.length>=128||batch.chars>=262144)flushConsole(serverId);
}

async function chooseServerJar(
  server: ManagedServer,
  window: BrowserWindow | null,
  unattended=false,
) {
  const activeSettings = await readActiveJarSettings();
  const activeName = activeSettings[server.id];

  if (
    typeof activeName === 'string' &&
    path.basename(activeName) === activeName &&
    activeName.toLowerCase().endsWith('.jar')
  ) {
    const activePath = path.join(server.path, activeName);

    try {
      const activeStat = await fs.lstat(activePath);
      if (activeStat.isFile() && !activeStat.isSymbolicLink()) {
        return activePath;
      }
    } catch(error){
      if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;
    }
    throw Error('The active server JAR is missing or unsafe. Select another JAR under Software.');
  }
  const files = await fs.readdir(server.path);
  const jars = files.filter((file) => file.toLowerCase().endsWith('.jar'));

  if (!jars.length) {
    throw new Error('No server JAR files were found in this folder.');
  }

  if (jars.length === 1) return path.join(server.path, jars[0]);
  if(unattended)throw Error('Select the startup JAR on the host first.');

  const options = {
    title: 'Choose the Minecraft server JAR',
    defaultPath: server.path,
    properties: ['openFile' as const],
    filters: [{ name: 'Java archives', extensions: ['jar'] }],
  };

  const result = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options);

  if (result.canceled || !result.filePaths[0]) {
    throw new Error('Server launch cancelled: no JAR was selected.');
  }

  const selected = path.resolve(result.filePaths[0]);

  if (
    path.dirname(selected).toLowerCase() !==
    path.resolve(server.path).toLowerCase()
  ) {
    throw new Error(
      'Choose a JAR located directly inside the selected server folder.',
    );
  }

  return selected;
}

async function confirmEula(
  server: ManagedServer,
  window: BrowserWindow | null,
  unattended = false,
) {
  const eulaPath = await resolveDOALFilePath(server.path, 'eula.txt');
  let content = '';

  try {
    content = await fs.readFile(eulaPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  if (/^\s*eula\s*=\s*true\s*$/im.test(content)) return;

  if (unattended)
    throw Error('Automatic restart cancelled. EULA confirmation required.');
  while (true) {
    const options = {
      type: 'warning' as const,
      title: 'Minecraft End User License Agreement',
      message: 'Minecraft server EULA acceptance is required.',
      detail:
        'Read the official agreement before continuing:\nhttps://aka.ms/MinecraftEULA\n\n' +
        'If you choose Accept EULA & Continue, DOAL will write eula=true to this server folder.',
      buttons: ['Open official EULA', 'Accept EULA & Continue', 'Cancel'],
      defaultId: 2,
      cancelId: 2,
      noLink: true,
    };

    const result = window
      ? await dialog.showMessageBox(window, options)
      : await dialog.showMessageBox(options);

    if (result.response === 0) {
      await shell.openExternal('https://aka.ms/MinecraftEULA');
      continue;
    }

    if (result.response !== 1) {
      throw new Error(
        'Server launch cancelled because the EULA was not accepted.',
      );
    }

    const updated = /^\s*eula\s*=.*$/im.test(content)
      ? content.replace(/^\s*eula\s*=.*$/im, 'eula=true')
      : `${content.trimEnd()}${content.trim() ? '\n' : ''}eula=true\n`;

    if (content)
      await fs.copyFile(
        eulaPath,
        eulaPath + '.backup-' + randomUUID(),
        fs.constants.COPYFILE_EXCL,
      );
    const temp = eulaPath + '.' + randomUUID() + '.tmp';
    await fs.writeFile(temp, updated, { flag: 'wx' });
    await fs.rename(temp, eulaPath);
    return;
  }
}

// DOAL_ACTIVE_JAR_MANAGEMENT

const activeJarSettingsPath = path.join(
  app.getPath('userData'),
  'active-server-jars.json',
);

async function readActiveJarSettings(): Promise<Record<string, string>> {
  try {
    const value = JSON.parse(await fs.readFile(activeJarSettingsPath, 'utf8'));
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      Object.values(value).some((item) => typeof item !== 'string')
    )
      throw Error('Invalid startup JAR settings.');
    return value;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
}
let jarUpdates = Promise.resolve();
async function saveActiveJarSettings(
  settings: Record<string, string>,
): Promise<void> {
  await fs.mkdir(path.dirname(activeJarSettingsPath), { recursive: true });
  const temporary = `${activeJarSettingsPath}.${randomUUID()}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(settings, null, 2), {
    flag: 'wx',
  });
  await fs.rename(temporary, activeJarSettingsPath);
}

type SoftwareRecovery={backup:string;previous:string;next:string;at:number};
const recoveryFile=(id:string)=>path.join(app.getPath('userData'),'software-recovery',createHash('sha256').update(id).digest('hex')+'.json');
async function readSoftwareRecovery(id:string):Promise<SoftwareRecovery|null>{
 try{const value=JSON.parse(await fs.readFile(recoveryFile(id),'utf8'));if(!/^backup-[a-zA-Z0-9-]+$/.test(value.backup)||![value.previous,value.next].every(n=>typeof n==='string'&&/^[\w.+-]+\.jar$/i.test(n)))throw Error('Invalid software recovery data.');return value;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;}
}
async function saveSoftwareRecovery(id:string,value:SoftwareRecovery){const file=recoveryFile(id);await fs.mkdir(path.dirname(file),{recursive:true});const tmp=file+'.'+randomUUID()+'.tmp';try{await fs.writeFile(tmp,JSON.stringify(value),{flag:'wx'});await fs.rename(tmp,file);}finally{await fs.rm(tmp,{force:true});}}
async function updateStartupJar(id:string,fileName:string){const update=jarUpdates.then(async()=>{const settings=await readActiveJarSettings();settings[id]=fileName;await saveActiveJarSettings(settings);});jarUpdates=update.catch(()=>{});await update;}
ipcMain.handle('software:recovery',async(_event,id:string)=>{getServer(id,await loadServers());return readSoftwareRecovery(id);});
// The storage lock protects rollback against concurrent start and storage operations.
// Register after the storage lock helper is defined; function declarations are hoisted.
storageAction('software:rollback',async(_event,id:string)=>{
 const server=getServer(id,await loadServers());const record=await readSoftwareRecovery(id);if(!record)throw Error('No software recovery point.');
 if((await readActiveJarSettings())[id]!==record.next)throw Error('Startup JAR changed after upgrade. Use the backup manager for manual recovery.');
 const source=await storage.backupPath(server.path,record.backup);if(!(await fs.lstat(path.join(source,record.previous))).isFile())throw Error('Previous JAR is absent from the recovery backup.');
 await storage.verifyBackupIntegrity(source);const result=await storage.restore(server.path,record.backup);await updateStartupJar(id,record.previous);await fs.rm(recoveryFile(id),{force:true});return {...result,previous:record.previous};
});
async function getDOALInstalledJars(server: ManagedServer) {
  const settings = await readActiveJarSettings();
  const entries = await fs.readdir(server.path, { withFileTypes: true });
  const jars = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.jar')) continue;

    const fullPath = path.join(server.path, entry.name);
    const stat = await fs.lstat(fullPath);

    if (!stat.isFile() || stat.isSymbolicLink()) continue;

    jars.push({
      fileName: entry.name,
      sizeBytes: stat.size,
      modifiedAt: stat.mtimeMs,
      active: settings[server.id] === entry.name,
    });
  }

  return jars.sort((a, b) =>
    a.active !== b.active ? (a.active ? -1 : 1) : b.modifiedAt - a.modifiedAt,
  );
}

ipcMain.handle('servers:java-diagnostics', async (_event, id?: string) => {
  if (!id) return probeJava('');
  getServer(id, await loadServers());
  return probeJava((await settingsFor(id).read()).javaPath);
});
ipcMain.handle('servers:launch-settings', async (_event, id: string) => {
  getServer(id, await loadServers());
  return settingsFor(id).read();
});
ipcMain.handle(
  'servers:save-launch',
  async (_event, id: string, input: LaunchConfig) => {
    getServer(id, await loadServers());
    return withLaunchLock(id, async () => {
      const store = settingsFor(id);
      const options = applyLaunchOptions(await store.read(), input);
      const java = await probeJava(
        options.javaPath,
        validateLaunch(options).slice(2),
      );
      if (!java.installed) throw Error(java.error ?? 'Java unavailable.');
      await store.save(options);
      return options;
    });
  },
);
ipcMain.handle(
  'servers:choose-java',
  async (event, id: string, reset: boolean) => {
    getServer(id, await loadServers());
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || event.senderFrame !== owner.webContents.mainFrame)
      throw Error('Invalid window.');
    return withLaunchLock(id, async () => {
      const store = settingsFor(id);
      const options = await store.read();
      let javaPath = '';
      if (reset !== true) {
        const result = await dialog.showOpenDialog(owner, {
          title: 'Choose a trusted Java installation (java.exe)',
          properties: ['openFile'],
          filters: [{ name: 'Java executable', extensions: ['exe'] }],
        });
        if (result.canceled) return options;
        javaPath = result.filePaths[0];
      }
      const changed = { ...options, javaPath };
      validateLaunch(changed);
      const java = await probeJava(javaPath);
      if (!java.installed) throw Error(java.error ?? 'Java unavailable.');
      await store.save(changed);
      return changed;
    });
  },
);

ipcMain.handle('servers:jars', async (_event, serverId: string) => {
  try {
    const server = getServer(serverId, await loadServers());
    return { ok: true, jars: await getDOALInstalledJars(server) };
  } catch (error) {
    return {
      ok: false,
      jars: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
});

storageAction(
  'servers:set-active-jar',
  async (_event, serverId: string, fileName: string) => {
    try {
      const server = getServer(serverId, await loadServers());

      if (
        launching.has(serverId) ||
        processes.has(serverId)
      ) {
        throw new Error('Stop the server before changing its active software.');
      }

      if (
        typeof fileName !== 'string' ||
        path.basename(fileName) !== fileName ||
        !fileName.toLowerCase().endsWith('.jar')
      ) {
        throw new Error('Invalid JAR filename.');
      }

      const fullPath = await resolveDOALFilePath(server.path, fileName);
      const stat = await fs.lstat(fullPath);

      if (!stat.isFile() || stat.isSymbolicLink()) {
        throw new Error('Selected JAR is not a regular file.');
      }

      const options = await settingsFor(serverId).read();
      const requirement = options.requirements?.[fileName];
      if (requirement && requirement.size === stat.size && requirement.mtime === stat.mtimeMs) {
        const java = await probeJava(await javaExecutable(options.javaPath));
        if (!java.installed || !java.majorVersion || java.majorVersion < requirement.major)
          throw Error('Select Java ' + requirement.major + ' or newer before switching software.');
      }
      const previous = (await readActiveJarSettings())[serverId];
      if (previous === fileName) return {ok:true,fileName};
      const backup = await storage.snapshot(server.path, {name:'Before software switch', description: 'Startup JAR: ' + (previous ?? 'automatic') + ' -> ' + fileName});
      const update = jarUpdates.then(async () => {
        const settings = await readActiveJarSettings();
        settings[serverId] = fileName;
        await saveActiveJarSettings(settings);
      });
      jarUpdates = update.catch(() => {});
      await update;

      return { ok: true, fileName, backup: backup.name };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);

const retries = new Map<string, AbortController>();
let closing = false;
type Retry = {
  jarPath: string;
  modified: number;
  size: number;
  attempt: number;
  signal: AbortSignal;
};
async function recover(
  server: ManagedServer,
  options: LaunchOptions,
  previous: Omit<Retry, 'signal'>,
) {
  const id = server.id;
  const controller = new AbortController();
  const { signal } = controller;
  retries.set(id, controller);
  const message =
    'Restart ' +
    previous.attempt +
    ' of ' +
    options.retryLimit +
    ' in ' +
    recoveryDelay(previous.attempt,options.retryDelay??30) +
    's. Stop cancels it.';
  runtimeStates.set(id, {
    state: 'starting',
    error: message,
    startedAt: null,
    exitCode: null,
  });
  broadcastStatus(id);
  sendConsole(id, 'system', message);
  recoveryNotice(id,'Recovery scheduled',message);
  try {
    await delay(recoveryDelay(previous.attempt,options.retryDelay??30)*1000, undefined, { signal });
    signal.throwIfAborted();
    await withLaunchLock(id, async () => {
      const current = getServer(id, await loadServers());
      if (current.path !== server.path) throw Error('Server folder changed.');
      await startServer(current, options, null, false, { ...previous, signal });
    });
    recoveryNotice(id,'Recovery launched','Server process restarted.');
  } catch (error) {
    if (processes.has(id)||retries.get(id)!==controller) return;
    const reason = signal.aborted
      ? 'Automatic restart cancelled.'
      : String(error);
    runtimeStates.set(id, {
      state: signal.aborted ? 'stopped' : 'error',
      error: signal.aborted ? undefined : reason,
      startedAt: null,
      exitCode: null,
    });
    sendConsole(id, 'system', reason);
    broadcastStatus(id);
    recoveryNotice(id,signal.aborted?'Recovery cancelled':'Recovery failed',signal.aborted?'Stopped by request.':'Automatic restart stopped. Check the diagnostic log.');
  } finally {
    if(retries.get(id)===controller)retries.delete(id);
  }
}

async function startServer(
  server: ManagedServer,
  config: LaunchConfig,
  window: BrowserWindow | null,
  restart = false,
  retry?: Retry,
  unattended=false,
  permitted:()=>boolean=()=>true,
) {
  if (processes.has(server.id) && !restart)
    throw Error('Server is already running.');
  if(!retry&&retries.has(server.id)){retries.get(server.id)?.abort();retries.delete(server.id);runtimeStates.set(server.id,{state:'stopped',startedAt:null,exitCode:null});broadcastStatus(server.id);}
  const store = settingsFor(server.id);
  const options = applyLaunchOptions(await store.read(), config);
  const args = validateLaunch(options);
  const executable = await javaExecutable(options.javaPath);
  const java = await probeJava(executable, args.slice(2));
  if (!java.installed) throw Error(java.error ?? 'Java unavailable.');
  if(unattended){
    const jars=await getDOALInstalledJars(server)
    if(jars.length!==1&&!jars.some(j=>j.active))throw Error('Select a startup JAR before scheduling.')
  }
  const jarPath = retry?.jarPath ?? (await chooseServerJar(server, window,unattended||!!retry));
  const jarName = path.basename(jarPath);
  const forgeArgs=forgeLaunch(jarName);
  if(forgeArgs){const f=await resolveDOALFilePath(server.path,forgeArgs);if(!(await fs.lstat(f)).isFile())throw Error('Forge launch arguments missing. Reinstall into a fresh server folder.');
    const target=nativeCompanionTarget(jarName);if(target&&java.majorVersion!==(target.loader==='forge'?17:21))throw Error('Select Java '+(target.loader==='forge'?17:21)+' for this Minecraft/loader target.');}
  const stat = await fs.lstat(jarPath);
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    !jarName.toLowerCase().endsWith('.jar')
  )
    throw Error('Choose a regular JAR file.');
  const requirement = options.requirements?.[jarName];
  if (
    requirement &&
    requirement.size === stat.size &&
    requirement.mtime === stat.mtimeMs &&
    java.majorVersion &&
    java.majorVersion < requirement.major
  )
    throw Error(
      jarName +
        ' requires Java ' +
        requirement.major +
        ' or newer. Selected Java ' +
        java.majorVersion +
        '.',
    );
  if (retry && (stat.size !== retry.size || stat.mtimeMs !== retry.modified))
    throw Error('JAR changed. Start manually to continue.');
  if(!permitted())throw Error('Permission changed before launch.');
  await confirmEula(server, window, !!retry||unattended);
  if (!retry) await store.save(options);
  if (restart && processes.has(server.id)) await stopServer(server.id);
  retry?.signal.throwIfAborted();
  if(!permitted())throw Error('Permission changed before launch.');
  if (closing || installing.has(server.id) || processes.has(server.id))
    throw Error('Server is busy.');

  runtimeStates.set(server.id, {
    state: 'starting',
    startedAt: null,
    exitCode: null,
  });

  broadcastStatus(server.id);
  sendConsole(
    server.id,
    'system',
    `Starting ${server.name} using ${jarName}...`,
  );

  const child = spawn(executable, [...args, ...(forgeArgs?['@'+forgeArgs]:['-jar',jarName]), 'nogui'], {
    cwd: server.path,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  processes.set(server.id, { child, server });
  child.stdin.on('error', (error) =>
    sendConsole(server.id, 'system', 'Command stream: ' + error.message),
  );

  consolePlayers.set(server.id,new Map());
  const playerPoll=setInterval(()=>{
    if(processes.get(server.id)?.child===child && child.stdin.writable && !stopping.has(server.id))child.stdin.write('list\n');
  },10000);
  child.once('close',()=>clearInterval(playerPoll));
  let chatTail=''
  child.stdout.on('data', (data: Buffer) => {
    const chunks=(chatTail+data.toString('utf8')).split(/\r?\n/)
    chatTail=(chunks.pop()??'').slice(-2048)
    for(const line of chunks){
      const chat=line.match(/\[Server thread\/INFO\]: (?:\[Not Secure\] )?<([a-z0-9_]{1,16})> (.{1,400})$/i)
      if(chat){const n={serverId:server.id,category:'chat',message:'<'+chat[1]+'> '+chat[2]};relay.enqueue(n);webhooks.enqueue(n);}
    }
    sendConsole(server.id, 'stdout', data.toString('utf8'));
    processPlayerLogChunk(server.id, server.path, data.toString('utf8'));
  });

  child.stderr.on('data', (data: Buffer) => {
    sendConsole(server.id, 'stderr', data.toString('utf8'));
  });

  child.once('spawn', () => {
    runtimeStates.set(server.id, {
      state: 'running',
      startedAt: Date.now(),
      exitCode: null,
    });

    broadcastStatus(server.id);
    sendConsole(server.id, 'system', 'Server process started.');
  });

  child.once('error', (error) => {
    processes.delete(server.id);
    runtimeStates.set(server.id, {
      state: 'error',
      startedAt: null,
      exitCode: null,
      error: error.message,
    });

    broadcastStatus(server.id);
    sendConsole(
      server.id,
      'system',
      `Failed to start server: ${error.message}`,
    );
  });

  child.once('exit', (code, signal) => {
    const requested = stopping.delete(server.id);
    if (processes.get(server.id)?.child !== child) return;
    processes.delete(server.id);
    consolePlayers.delete(server.id);
    closePlayerSessions(server.id);
    const crashed = !requested && code !== 0;
    const uptimeMs=Date.now()-(runtimeStates.get(server.id)?.startedAt??Date.now());

    runtimeStates.set(server.id, {
      state: crashed ? 'error' : 'stopped',
      error: crashed
        ? 'Unexpected server exit: ' + (signal ?? code)
        : undefined,
      startedAt: null,
      exitCode: code,
    });

    broadcastStatus(server.id);
    sendConsole(
      server.id,
      'system',
      `Server process exited (code: ${code ?? 'unknown'}, signal: ${signal ?? 'none'}).`,
    );
    if (crashed && !closing) {
      notify({serverId:server.id,category:'automation',message:'Unexpected server exit. Check console and recovery status.'});
      operationEvent(server.id,'crashed');
      const attempt=nextRecovery(retry?.attempt??0,options.retryLimit??0,uptimeMs);
      if(attempt!==null)void recover(server,options,{attempt,jarPath,modified:stat.mtimeMs,size:stat.size});
      else if(options.retryLimit)recoveryNotice(server.id,'Recovery limit reached','Crash loop protection stopped automatic restarts.');
    }
  });

  await new Promise<void>((resolve, reject) => {
    const onSpawn = () => {
      cleanup();
      resolve();
    };

    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };

    const cleanup = () => {
      child.removeListener('spawn', onSpawn);
      child.removeListener('error', onError);
    };

    child.once('spawn', onSpawn);
    child.once('error', onError);
  });

  return { ok: true };
}

async function stopServer(serverId: string) {
  const running = processes.get(serverId);

  if (!running) {
    retries.get(serverId)?.abort();
    return { ok: true, alreadyStopped: true };
  }

  const child = running.child;

  stopping.add(serverId);
  sendConsole(serverId, 'system', 'Requesting graceful shutdown...');
  if (child.stdin.writable) child.stdin.write('stop\n');
  await new Promise<void>((resolve, reject) => {
    function done() {
      clearTimeout(timer);
      resolve();
    }
    const timer = setTimeout(() => {
      child.off('exit', done);
      reject(
        Error(
          'Shutdown is still in progress. Wait for saves to finish or use Force stop if the server is stuck.',
        ),
      );
    }, 15000);
    child.once('exit', done);
  });
  return { ok: true };
}

ipcMain.handle('servers:force-stop', async (event, id: string) => {
  const running = processes.get(id);
  const owner = BrowserWindow.fromWebContents(event.sender);
  if (!running || !owner || event.senderFrame !== owner.webContents.mainFrame)
    return { ok: false, error: 'No active server.' };
  const { response } = await dialog.showMessageBox(owner, {
    type: 'warning',
    message: 'Force stop ' + running.server.name + '?',
    detail: 'Unsaved world data may be lost. Try Stop first.',
    buttons: ['Cancel', 'Force stop'],
    cancelId: 0,
    defaultId: 0,
  });
  if (response !== 1 || processes.get(id) !== running) return { ok: true };
  stopping.add(id);
  if (!running.child.kill('SIGKILL')) {
    stopping.delete(id);
    return { ok: false, error: 'Termination failed.' };
  }
  return { ok: true };
});

// DOAL_CRASH_DIAGNOSTICS

type DOALCrashLog = {
  fileName: string;
  relativePath: string;
  modifiedAt: number;
  sizeBytes: number;
  content: string;
};

async function findDOALCrashLogs(serverPath: string): Promise<DOALCrashLog[]> {
  const candidates = [
    path.join(serverPath, 'crash-reports'),
    path.join(serverPath, 'logs'),
  ];

  const results: DOALCrashLog[] = [];

  for (const directory of candidates) {
    let entries;

    try {
      await resolveDOALFilePath(
        serverPath,
        path.relative(serverPath, directory),
      );
      entries = await fs.readdir(directory, { withFileTypes: true });
    } catch {
      continue;
    }

    const files = entries.filter(
      (entry) =>
        entry.isFile() &&
        !entry.isSymbolicLink() &&
        (entry.name.endsWith('.txt') ||
          entry.name.endsWith('.log') ||
          entry.name.endsWith('.gz')),
    );

    for (const entry of files) {
      const fullPath = path.join(directory, entry.name);

      try {
        const stat = await fs.lstat(fullPath);
        if (!stat.isFile() || stat.isSymbolicLink()) continue;

        results.push({
          fileName: entry.name,
          relativePath: path.relative(serverPath, fullPath),
          modifiedAt: stat.mtimeMs,
          sizeBytes: stat.size,
          content: '',
        });
      } catch {
        // Ignore files that disappear while scanning.
      }
    }
  }

  return results.sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, 30);
}

ipcMain.handle('servers:crash-logs', async (_event, serverId: string) => {
  try {
    const server = getServer(serverId, await loadServers());
    return { ok: true, logs: await findDOALCrashLogs(server.path) };
  } catch (error) {
    return {
      ok: false,
      logs: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
});

ipcMain.handle(
  'servers:read-diagnostic-log',
  async (_event, serverId: string, relativePath: string) => {
    try {
      const server = getServer(serverId, await loadServers());

      if (
        typeof relativePath !== 'string' ||
        relativePath.length > 300 ||
        path.isAbsolute(relativePath)
      ) {
        throw new Error('Invalid log path.');
      }

      const parts = relativePath.split(/[\\/]/);
      if (
        parts.length !== 2 ||
        !['logs', 'crash-reports'].includes(parts[0]) ||
        !/^[^:]+\.(?:log|txt|gz)$/i.test(parts[1])
      )
        throw Error('Choose a log or crash report.');
      const fullPath = await resolveDOALFilePath(server.path, relativePath);

      const stat = await fs.lstat(fullPath);

      if (!stat.isFile() || stat.isSymbolicLink()) {
        throw new Error('Log is not a regular file.');
      }

      const limit = 50000;
      const handle = await fs.open(fullPath, 'r');
      let content = '';
      let truncated = false;
      try {
        if (fullPath.endsWith('.gz')) {
          if (stat.size > 32 * 1024 * 1024)
            throw Error('Compressed logs are limited to 32 MB.');
          const decoder = createGunzip();
          const input = handle.createReadStream({ autoClose: false });
          let bytes = 0;
          input.once('error', (error) => decoder.destroy(error));
          input.pipe(decoder);
          decoder.setEncoding('utf8');
          try {
            for await (const part of decoder) {
              bytes += Buffer.byteLength(part);
              if (bytes > 64 * 1024 * 1024)
                throw Error('Expanded log exceeds 64 MB.');
              content += part;
              if (content.length > limit) {
                truncated = true;
                content = content.slice(-limit);
              }
            }
          } finally {
            input.destroy();
            decoder.destroy();
          }
        } else {
          const buffer = Buffer.alloc(Math.min(stat.size, limit));
          const { bytesRead } = await handle.read(
            buffer,
            0,
            buffer.length,
            stat.size - buffer.length,
          );
          content = buffer.toString('utf8', 0, bytesRead);
          truncated = stat.size > limit;
        }
      } finally {
        await handle.close();
      }
      return {
        ok: true,
        fileName: path.basename(fullPath),
        content,
        truncated,
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);

ipcMain.handle('servers:process-details', async (_event, serverId: string) => {
  try {
    const server = getServer(serverId, await loadServers());
    const running: any = processes.get(serverId) ?? null;
    const status = getRuntimeStatus(serverId);

    return {
      ok: true,
      serverId,
      running: Boolean(running),
      pid: running?.pid ?? running?.child?.pid ?? null,
      status,
      serverPath: server.path,
      checkedAt: Date.now(),
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
});

let previousCpuSample = os.cpus();

ipcMain.handle('system:stats', () => {
  const current = os.cpus();
  let total = 0;
  let idle = 0;

  current.forEach((cpu, index) => {
    const old = previousCpuSample[index];
    const oldTotal = old
      ? Object.values(old.times).reduce((a, b) => a + b, 0)
      : 0;
    const newTotal = Object.values(cpu.times).reduce((a, b) => a + b, 0);
    total += Math.max(0, newTotal - oldTotal);
    idle += Math.max(0, cpu.times.idle - (old?.times.idle ?? 0));
  });

  previousCpuSample = current;

  return {
    cpuPercent: total > 0 ? Math.round((1 - idle / total) * 100) : 0,
    memoryTotal: os.totalmem(),
    memoryFree: os.freemem(),
    memoryUsed: os.totalmem() - os.freemem(),
  };
});
ipcMain.handle('servers:get', async () => loadServers());

let registryQueue = Promise.resolve();
function registryAction(
  channel: string,
  handler: Parameters<typeof ipcMain.handle>[1],
) {
  ipcMain.handle(channel, (event, ...args) => {
    const next = registryQueue.then(() => handler(event, ...args));
    registryQueue = next.then(
      () => {},
      () => {},
    );
    return next;
  });
}
registryAction('servers:add-existing', async (event, create = false, name?: string) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) return null;

  let folderPath: string;
  if (create === true && name !== undefined) {
    if (typeof name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,63}$/.test(name) || name.trim() !== name || /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(name)) return { error: 'Invalid server name.' };
    folderPath = path.join(defaultServerDirectory(), name);
    await fs.mkdir(defaultServerDirectory(), { recursive: true });
  } else if (create === true) {
    const result = await dialog.showSaveDialog(window, {
      title: 'Choose a new server folder name',
      buttonLabel: 'Create folder',
      defaultPath: path.join(defaultServerDirectory(),'Minecraft Server'),
    });
    if (result.canceled || !result.filePath) return null;
    folderPath = result.filePath;
  } else {
    const result = await dialog.showOpenDialog(window, {
      title: 'Select Minecraft server folder',
      properties: ['openDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    folderPath = result.filePaths[0];
  }
  const servers = await loadServers();

  const duplicate = servers.find(
    (server) => server.path.toLowerCase() === folderPath.toLowerCase(),
  );

  if (duplicate) return { error: 'This server folder has already been added.' };
  if (create === true) {
    try {
      await fs.mkdir(folderPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST')
        return {
          error: 'Choose a new folder name. Existing files were preserved.',
        };
      throw error;
    }
  }

  const server: ManagedServer = {
    id: randomUUID(),
    name: path.basename(folderPath),
    path: folderPath,
  };

  servers.push(server);
  await saveServers(servers);

  return { server };
});

ipcMain.handle('servers:detect', async (_event, serverId: string) => {
  const server = getServer(serverId, await loadServers());
  return detectServer(server);
});

ipcMain.handle('servers:properties', async (_event, serverId: string) => {
  const server = getServer(serverId, await loadServers());
  const propertiesPath = await resolveDOALFilePath(server.path,'server.properties');

  let content: string;

  try {
    content = await fs.readFile(propertiesPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { exists: false, values: {} };
    }

    throw error;
  }

  const allowedProperties = new Set([
    'motd',
    'gamemode',
    'difficulty',
    'max-players',
    'online-mode',
    'server-port',
    'view-distance',
    'simulation-distance',
    'pvp',
    'spawn-protection',
    'allow-flight',
    'white-list',
    'enforce-whitelist',
    'level-name',
    'hardcore',
    'enable-command-block','level-seed','level-type','generate-structures','resource-pack','require-resource-pack','server-ip',
  ]);

  const values: Record<string, string> = {};

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) continue;

    const separator = trimmed.indexOf('=');
    if (separator < 0) continue;

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();

    if (allowedProperties.has(key)) values[key] = value;
  }

  return { exists: true, values };
});

storageAction(
  'servers:properties:save',
  async (_event, serverId: string, values: Record<string, string>) => {
    try {
      const server = getServer(serverId, await loadServers());

      if (processes.has(serverId)||launching.has(serverId)) {
        throw new Error('Stop this server before changing its configuration.');
      }

      if (!values || typeof values !== 'object' || Array.isArray(values)) {
        throw new Error('Invalid server properties.');
      }

      const rules: Record<string, (value: string) => boolean> = {
        motd: (value) => value.length <= 256 && !/[\r\n\0]/.test(value),
        gamemode: (value) =>
          ['survival', 'creative', 'adventure', 'spectator'].includes(value),
        difficulty: (value) =>
          ['peaceful', 'easy', 'normal', 'hard'].includes(value),
        'max-players': (value) =>
          /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 1000,
        'online-mode': (value) => ['true', 'false'].includes(value),
        'server-port': (value) =>
          /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 65535,
        'view-distance': (value) =>
          /^\d+$/.test(value) && Number(value) >= 2 && Number(value) <= 32,
        'simulation-distance': (value) =>
          /^\d+$/.test(value) && Number(value) >= 2 && Number(value) <= 32,
        pvp: (value) => ['true', 'false'].includes(value),
        'spawn-protection': (value) =>
          /^\d+$/.test(value) && Number(value) >= 0 && Number(value) <= 64,
        'allow-flight': (value) => ['true', 'false'].includes(value),
        'white-list': (value) => ['true', 'false'].includes(value),
        'enforce-whitelist': (value) => ['true', 'false'].includes(value),
        'level-name': (value) =>
          /^[a-zA-Z0-9._-]{1,64}$/.test(value) &&
          value !== '.' &&
          value !== '..'&&!/^\.doal-/i.test(value),
        hardcore: (value) => ['true', 'false'].includes(value),
        'level-seed':value=>value.length<=128&&!/[\r\n\0]/.test(value),
        'level-type':value=>/^[\w.:\\-]{1,96}$/.test(value),
        'generate-structures':value=>['true','false'].includes(value),
        'resource-pack':value=>value===''||(/^https?:/i.test(value)&&!/[\r\n\0]/.test(value)&&value.length<=2048),
        'require-resource-pack':value=>['true','false'].includes(value),
        'server-ip':value=>/^[a-zA-Z0-9.:_-]{0,255}$/.test(value),
        'enable-command-block': (value) => ['true', 'false'].includes(value),
      };

      for (const [key, value] of Object.entries(values)) {
        if (!Object.prototype.hasOwnProperty.call(rules, key)) {
          throw new Error('Unsupported server property: ' + key);
        }
        if (typeof value !== 'string' || !rules[key](value)) {
          throw new Error(
            'Invalid value for ' +
              key +
              '. Check the allowed values and ranges.',
          );
        }
      }

      const propertiesPath = await resolveDOALFilePath(server.path,'server.properties');
      let original: string;

      try {
        original = await fs.readFile(propertiesPath, 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          throw new Error(
            'server.properties does not exist. Start the server once to generate it.',
          );
        }
        throw error;
      }

      const newline = original.includes('\r\n') ? '\r\n' : '\n';
      const lines = original.split(/\r?\n/);
      const updatedKeys = new Set<string>();

      const updatedLines = lines.map((line) => {
        const match = line.match(/^(\s*)([^#\s][^=]*?)(\s*=\s*)(.*)$/);
        if (!match) return line;

        const key = match[2].trim();
        if (!Object.prototype.hasOwnProperty.call(values, key)) return line;

        updatedKeys.add(key);
        return match[1] + key + match[3] + values[key];
      });

      for (const [key, value] of Object.entries(values)) {
        if (!updatedKeys.has(key)) updatedLines.push(key + '=' + value);
      }

      const updated = updatedLines.join(newline);
      const temporaryPath = path.join(
        server.path,
        '.server-properties-' + randomUUID() + '.tmp',
      );

      try {
        const recovery=await storage.directory(server.path,'.doal-recovery')
        await fs.copyFile(propertiesPath,path.join(recovery,randomUUID()+'-server.properties'),fs.constants.COPYFILE_EXCL)
        await fs.writeFile(temporaryPath, updated, {
          encoding: 'utf8',
          flag: 'wx',
        });
        await fs.rename(temporaryPath, propertiesPath);
      } catch (error) {
        await fs.unlink(temporaryPath).catch(() => undefined);
        throw error;
      }

      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);

ipcMain.handle(
  'servers:start',
  async (event, serverId: string, config: LaunchConfig = {}) => {
    try {
      const server = getServer(serverId, await loadServers());
      const window = BrowserWindow.fromWebContents(event.sender);
      return await withLaunchLock(serverId, () =>
        startServer(server, config ?? {}, window),
      );
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);

ipcMain.handle('servers:stop', async (_event, serverId: string) => {
  try {
    getServer(serverId, await loadServers());
    return await stopServer(serverId);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
});

ipcMain.handle(
  'servers:restart',
  async (event, serverId: string, config: LaunchConfig = {}) => {
    try {
      const server = getServer(serverId, await loadServers());

      const window = BrowserWindow.fromWebContents(event.sender);
      return await withLaunchLock(serverId, () =>
        startServer(server, config ?? {}, window, true),
      );
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);

// DOAL_CONSOLE_COMMAND_MANAGER

type DOALSavedCommand = {
  id: string;
  name: string;
  command: string;
  description: string;
  createdAt: number;
};

type DOALConsoleStore = {
  history: Record<string, string[]>;
  saved: Record<string, DOALSavedCommand[]>;
  aliases: Record<string, Record<string, string>>;
};

const consoleStorePath = path.join(
  app.getPath('userData'),
  'console-command-store.json',
);

async function loadConsoleStore(): Promise<DOALConsoleStore> {
  try {
    const value = JSON.parse(await fs.readFile(consoleStorePath, 'utf8'));
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      [value.history, value.saved, value.aliases].some(
        (item) =>
          item !== undefined &&
          (!item || typeof item !== 'object' || Array.isArray(item)),
      ) ||
      Object.values(value.history ?? {}).some(
        (items) =>
          !Array.isArray(items) || items.some((v) => typeof v !== 'string'),
      ) ||
      Object.values(value.saved ?? {}).some(
        (items) =>
          !Array.isArray(items) ||
          items.some(
            (v) =>
              !v ||
              typeof v.command !== 'string' ||
              typeof v.name !== 'string' ||
              typeof v.id !== 'string',
          ),
      ) ||
      Object.values(value.aliases ?? {}).some(
        (items) =>
          !items ||
          typeof items !== 'object' ||
          Array.isArray(items) ||
          Object.values(items).some((v) => typeof v !== 'string'),
      )
    )
      throw Error('Invalid command library.');

    return {
      history: value.history ?? {},
      saved: value.saved ?? {},
      aliases: value.aliases ?? {},
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      throw Error('Cannot read the command library. Original file preserved.', {
        cause: error,
      });
    return { history: {}, saved: {}, aliases: {} };
  }
}

async function saveConsoleStore(store: DOALConsoleStore): Promise<void> {
  await fs.mkdir(path.dirname(consoleStorePath), { recursive: true });

  const temporary = `${consoleStorePath}.${randomUUID()}.tmp`;

  await fs.writeFile(temporary, JSON.stringify(store, null, 2), {
    flag: 'wx',
  });

  await fs.rename(temporary, consoleStorePath);
}

let consoleWrites = Promise.resolve();
function consoleMutation(
  channel: string,
  handler: Parameters<typeof ipcMain.handle>[1],
) {
  ipcMain.handle(channel, (event, ...args) => {
    const result = consoleWrites.then(() => handler(event, ...args));
    consoleWrites = result.then(
      () => {},
      () => {},
    );
    return result;
  });
}
ipcMain.handle('console:get-data', async (_event, serverId: string) => {
  getServer(serverId, await loadServers());

  const store = await loadConsoleStore();

  return {
    history: store.history[serverId] ?? [],
    saved: store.saved[serverId] ?? [],
    aliases: store.aliases[serverId] ?? {},
  };
});

consoleMutation(
  'console:record-command',
  async (_event, serverId: string, command: string) => {
    getServer(serverId, await loadServers());

    if (
      typeof command !== 'string' ||
      !command.trim() ||
      command.length > 2000
    ) {
      throw new Error('Invalid console command.');
    }

    const store = await loadConsoleStore();
    const history = store.history[serverId] ?? [];

    store.history[serverId] = [
      command.trim(),
      ...history.filter((item) => item !== command.trim()),
    ].slice(0, 500);

    await saveConsoleStore(store);

    return { ok: true };
  },
);

consoleMutation('console:clear-history', async (_event, serverId: string) => {
  getServer(serverId, await loadServers());

  const store = await loadConsoleStore();
  store.history[serverId] = [];
  await saveConsoleStore(store);

  return { ok: true };
});

consoleMutation(
  'console:save-command',
  async (
    _event,
    serverId: string,
    input: { name: string; command: string; description?: string },
  ) => {
    getServer(serverId, await loadServers());

    if (
      !input ||
      typeof input.name !== 'string' ||
      typeof input.command !== 'string' ||
      !input.name.trim() ||
      !input.command.trim() ||
      input.name.length > 80 ||
      input.command.length > 2000 ||
      (input.description !== undefined &&
        (typeof input.description !== 'string' ||
          input.description.length > 300))
    ) {
      throw new Error('Invalid saved command.');
    }

    const store = await loadConsoleStore();
    const commands = store.saved[serverId] ?? [];

    const saved: DOALSavedCommand = {
      id: randomUUID(),
      name: input.name.trim(),
      command: input.command.trim(),
      description: input.description?.trim() ?? '',
      createdAt: Date.now(),
    };

    store.saved[serverId] = [...commands, saved].slice(-200);
    await saveConsoleStore(store);

    return { ok: true, saved };
  },
);

consoleMutation(
  'console:delete-command',
  async (_event, serverId: string, commandId: string) => {
    getServer(serverId, await loadServers());

    const store = await loadConsoleStore();
    store.saved[serverId] = (store.saved[serverId] ?? []).filter(
      (item) => item.id !== commandId,
    );

    await saveConsoleStore(store);
    return { ok: true };
  },
);

consoleMutation(
  'console:set-alias',
  async (_event, serverId: string, alias: string, command: string) => {
    getServer(serverId, await loadServers());

    if (
      typeof alias !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,32}$/.test(alias) ||
      Object.hasOwn(Object.prototype, alias) ||
      typeof command !== 'string' ||
      !command.trim() ||
      command.length > 2000
    ) {
      throw new Error('Invalid command alias.');
    }

    const store = await loadConsoleStore();
    store.aliases[serverId] ??= {};
    store.aliases[serverId][alias] = command.trim();

    await saveConsoleStore(store);
    return { ok: true };
  },
);

consoleMutation(
  'console:delete-alias',
  async (_event, serverId: string, alias: string) => {
    getServer(serverId, await loadServers());

    const store = await loadConsoleStore();
    delete store.aliases[serverId]?.[alias];

    await saveConsoleStore(store);
    return { ok: true };
  },
);

ipcMain.handle(
  'servers:command',
  async (_event, serverId: string, command: string) => {
    const running = processes.get(serverId);

    if (!running || runtimeStates.get(serverId)?.state !== 'running') {
      return { ok: false, error: 'This server is not running.' };
    }

    if (
      typeof command !== 'string' ||
      !command.trim() ||
      command.length > 500 ||
      /[\r\n\0]/.test(command)
    ) {
      return { ok: false, error: 'Enter a valid single-line server command.' };
    }

    try {
      running.child.stdin.write(`${command.trim()}\n`);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);

ipcMain.handle('servers:status', async (_event, serverId: string) => {
  getServer(serverId, await loadServers());
  return getRuntimeStatus(serverId);
});

ipcMain.handle('servers:statuses', async () => {
  const servers = await loadServers();
  return servers.map((server) => getRuntimeStatus(server.id));
});

// ========== WORLDS ==========

// ========== WORLD MANAGEMENT EXTENSIONS ==========

async function validateWorldFolder(directory: string): Promise<void> {
  const root = path.resolve(directory);
  const stat = await fs.lstat(root);

  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error('World path must be a regular folder.');
  }

  const levelData = path.join(root, 'level.dat');
  const levelStat = await fs.lstat(levelData).catch(() => null);

  if (!levelStat?.isFile() || levelStat.isSymbolicLink()) {
    throw new Error('This folder does not contain a valid Minecraft world (level.dat).');
  }

  const inspect = async (current: string): Promise<void> => {
    const entries = await fs.readdir(current, { withFileTypes: true });

    for (const entry of entries) {
      const absolute = path.join(current, entry.name);
      const info = await fs.lstat(absolute);

      if (info.isSymbolicLink()) {
        throw new Error(`World contains an unsupported symbolic link: ${entry.name}`);
      }

      if (info.isDirectory()) await inspect(absolute);
    }
  };

  await inspect(root);
}

async function getWorldDirectorySize(directory: string): Promise<number> {
  let total = 0;

  const walk = async (current: string): Promise<void> => {
    const entries = await fs.readdir(current, { withFileTypes: true });

    for (const entry of entries) {
      const absolute = path.join(current, entry.name);
      const info = await fs.lstat(absolute);

      if (info.isSymbolicLink()) continue;
      if (info.isDirectory()) await walk(absolute);
      else if (info.isFile()) total += info.size;
    }
  };

  await walk(directory);
  return total;
}

async function getActiveWorldName(serverPath: string): Promise<string> {
  const propertiesPath = path.join(serverPath, 'server.properties');

  try {
    const content = await fs.readFile(propertiesPath, 'utf8');
    const line = content.split(/\r?\n/).find((item) => /^\s*level-name\s*=/.test(item));
    return line ? line.split('=').slice(1).join('=').trim() || 'world' : 'world';
  } catch {
    return 'world';
  }
}

function validateWorldName(name: string): string {
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 80 || /^\.doal-/i.test(name.trim()) || /[. ]$/.test(name) ||
    name === '.' ||
    name === '..' ||
    /[<>:"/\\|?*\x00-\x1F]/.test(name)
  ) {
    throw new Error('Enter a valid world folder name.');
  }

  return name.trim();
}

ipcMain.handle(
  'worlds:details',
  async (_event, serverId: string) => {
    try {
      const server = getServer(serverId, await loadServers());
      const worldsRoot = path.resolve(server.path);
      const activeWorld = await getActiveWorldName(server.path);
      const entries = await fs.readdir(worldsRoot, { withFileTypes: true });
      const worlds = [];

      for (const entry of entries) {
        if (!entry.isDirectory()) continue;

        const directory = path.join(worldsRoot, entry.name);
        const levelData = await fs.lstat(path.join(directory, 'level.dat')).catch(() => null);

        if (!levelData?.isFile() || levelData.isSymbolicLink()) continue;

        worlds.push({
          name: entry.name,
          active: entry.name === activeWorld,
          sizeBytes: await getWorldDirectorySize(directory),
          modifiedAt: levelData.mtimeMs,
          metadata: await readLevelMetadata(path.join(directory,'level.dat')).catch(()=>undefined),
          path: entry.name,
          hasNether: await fs.access(path.join(directory, 'DIM-1')).then(() => true).catch(() => false),
          hasEnd: await fs.access(path.join(directory, 'DIM1')).then(() => true).catch(() => false),
        });
      }

      return { ok: true, worlds };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to inspect worlds.',
        worlds: [],
      };
    }
  },
);

storageAction(
  'worlds:import',
  async (_event, serverId: string, requestedName?: string) => {
    try {
      const server = getServer(serverId, await loadServers());

      if (processes.has(serverId)||launching.has(serverId)) {
        throw new Error('Stop the server before importing a world.');
      }

      const selection = await dialog.showOpenDialog({
        title: 'Select a Minecraft world folder',
        properties: ['openDirectory'],
      });

      if (selection.canceled || !selection.filePaths[0]) {
        return { ok: false, cancelled: true };
      }

      const source = path.resolve(selection.filePaths[0]);
      await validateWorldFolder(source);

      const folderName = validateWorldName(
        requestedName?.trim() || path.basename(source),
      );
      const destination = path.resolve(server.path, folderName);

      if (path.dirname(destination) !== path.resolve(server.path)) {
        throw new Error('Invalid world destination.');
      }

      await fs.access(destination).then(
        () => { throw new Error('A folder with that world name already exists.'); },
        (error) => {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        },
      );

      await storage.copyTree(source,destination);

      return { ok: true, name: folderName };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to import world.',
      };
    }
  },
);

storageAction(
  'worlds:export',
  async (_event, serverId: string, worldName: string) => {
    try {
      const server = getServer(serverId, await loadServers());
      const name = validateWorldName(worldName);
      const source = path.resolve(server.path, name);

      if (path.dirname(source) !== path.resolve(server.path)) {
        throw new Error('Invalid world path.');
      }

      await validateWorldFolder(source);

      const selection = await dialog.showOpenDialog({
        title: 'Choose where to export the world',
        properties: ['openDirectory'],
      });

      if (selection.canceled || !selection.filePaths[0]) {
        return { ok: false, cancelled: true };
      }

      const destination = path.join(selection.filePaths[0], name);

      await fs.access(destination).then(
        () => { throw new Error('A folder with that name already exists at the destination.'); },
        (error) => {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        },
      );

      await storage.copyTree(source,destination);

      return {
        ok: true,
        name,
        destination,
        sizeBytes: await getWorldDirectorySize(destination),
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to export world.',
      };
    }
  },
);

storageAction(
  'worlds:delete',
  async (_event, serverId: string, worldName: string) => {
    try {
      const server = getServer(serverId, await loadServers());

      if (processes.has(serverId)||launching.has(serverId)) {
        throw new Error('Stop the server before deleting a world.');
      }

      const name = validateWorldName(worldName);
      const activeWorld = await getActiveWorldName(server.path);

      if (name.toLowerCase() === activeWorld.toLowerCase()) {
        throw new Error('The active world cannot be deleted. Switch worlds first.');
      }

      const target = path.resolve(server.path, name);

      if (path.dirname(target) !== path.resolve(server.path)) {
        throw new Error('Invalid world path.');
      }

      await validateWorldFolder(target);
      await storage.archive(server.path,target);

      return { ok: true, name };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to delete world.',
      };
    }
  },
);

ipcMain.handle('worlds:list', async (_event, serverId: string) => {
  const server = getServer(serverId, await loadServers());
  let activeWorld = 'world';

  try {
    const content = await fs.readFile(
      path.join(server.path, 'server.properties'),
      'utf8',
    );
    activeWorld = content.match(/^level-name=(.*)$/m)?.[1]?.trim() || 'world';
  } catch {}

  const entries = await fs.readdir(server.path, { withFileTypes: true });
  const worlds: { name: string; active: boolean }[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    try {
      await fs.access(path.join(server.path, entry.name, 'level.dat'));
      worlds.push({ name: entry.name, active: entry.name === activeWorld });
    } catch {}
  }

  return { worlds, activeWorld };
});

storageAction(
  'worlds:switch',
  async (_event, serverId: string, worldName: string) => {
    try {
      const server = getServer(serverId, await loadServers());
      if (processes.has(serverId)||launching.has(serverId))
        throw new Error('Stop the server before switching worlds.');
      if (
        typeof worldName !== 'string' ||
        !/^[a-zA-Z0-9._-]{1,64}$/.test(worldName) ||
        worldName === '.' ||
        worldName === '..'
      ) {
        throw new Error('Invalid world name.');
      }

      await fs.access(await resolveDOALFilePath(server.path,path.join(worldName,'level.dat')));
      const file=await resolveDOALFilePath(server.path,'server.properties');
      await storage.snapshot(server.path,{name:'Before switching to '+worldName});
      const content = await fs.readFile(file, 'utf8');
      const newline = content.includes('\r\n') ? '\r\n' : '\n';
      const lines = content.split(/\r?\n/);
      let found = false;

      const updated = lines.map((line) => {
        if (/^\s*level-name\s*=/.test(line)) {
          found = true;
          return 'level-name=' + worldName;
        }
        return line;
      });

      if (!found) updated.push('level-name=' + worldName);
      const tmp=file+'.'+randomUUID()+'.tmp';await fs.writeFile(tmp,updated.join(newline),{flag:'wx'});await fs.rename(tmp,file);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);


import * as storage from './storage';
import type {BackupMetadata} from './storage';
function storageAction(channel:string,handler:Parameters<typeof ipcMain.handle>[1]){
 ipcMain.handle(channel,async(event,id,...args)=>{
   if(installing.has(id)||launching.has(id)||processes.has(id))return {ok:false,error:'Stop the server and wait for other operations to finish.'}
   installing.add(id)
   try{return await handler(event,id,...args)}
   catch(error){return {ok:false,error:error instanceof Error?error.message:String(error)}}
   finally{installing.delete(id)}
 })
}

ipcMain.handle('backups:list', async (_event, serverId: string) => {
  const server = getServer(serverId, await loadServers());
  const root=await storage.directory(server.path,'.doal-backups');
  const entries = await fs.readdir(root, { withFileTypes: true });
  const backups: { displayName?:string;world?:string;name: string; createdAt: number; description?: string; totalBytes?: number; fileCount?: number; compressedBytes?:number }[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || !/^backup-[a-zA-Z0-9-]+$/.test(entry.name))
      continue;
    try {
      const stat = await fs.stat(path.join(root, entry.name));
      let metadata: BackupMetadata | null = null;
      try {
        if(!(await fs.lstat(path.join(root,entry.name,'.doal-backup.json'))).isFile())continue;
        metadata = JSON.parse(
          await fs.readFile(
            path.join(root, entry.name, '.doal-backup.json'),
            'utf8',
          ),
        ) as BackupMetadata;
      } catch {}

      backups.push({
        name: entry.name,
        displayName:typeof metadata?.name==='string'?metadata.name:entry.name,
        world:typeof metadata?.world==='string'?metadata.world:undefined,
        createdAt: typeof metadata?.createdAt==='number'?metadata.createdAt:stat.mtimeMs,
        description: typeof metadata?.description==='string'?metadata.description:undefined,
        totalBytes: metadata?.totalBytes,
        fileCount: metadata?.files?.length,
      });
    } catch {}
  }

  for(const record of await archiveIndex(serverId))if(!backups.some(b=>b.name===record.name))backups.push({name:record.name,displayName:record.displayName,createdAt:record.createdAt,description:record.description,world:record.world,totalBytes:record.totalBytes,fileCount:record.fileCount,compressedBytes:record.compressedBytes});
  return backups.sort((a, b) => b.createdAt - a.createdAt);
});

const backupArchiveSettings=(id:string)=>path.join(app.getPath('userData'),'backup-archives',createHash('sha256').update(id).digest('hex')+'.json');
type ArchiveSettings={destination:string;compressedOnly:boolean};
async function readArchiveSettings(id:string):Promise<ArchiveSettings>{
 try{const raw=JSON.parse(await fs.readFile(backupArchiveSettings(id),'utf8'));if(typeof raw.destination!=='string'||!path.isAbsolute(raw.destination))throw Error('Invalid backup archive settings.');return {destination:raw.destination,compressedOnly:raw.compressedOnly===true};}
 catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {destination:'',compressedOnly:false};throw e;}
}
const archiveIndexFile=(id:string)=>path.join(app.getPath('userData'),'backup-archives',createHash('sha256').update(id).digest('hex')+'.index.json');
async function archiveIndex(id:string):Promise<ArchiveRecord[]>{try{const records=JSON.parse(await fs.readFile(archiveIndexFile(id),'utf8'));if(!Array.isArray(records)||records.some(r=>!r||typeof r.file!=='string'||!path.isAbsolute(r.file)||!/^backup-[a-zA-Z0-9-]+$/.test(r.name)||path.basename(r.file)!==r.name+'.tar.gz'||!/^[a-f0-9]{64}$/.test(r.sha256)))throw Error('Invalid compressed backup index.');return records;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return [];throw e;}}
async function writeArchiveJson(file:string,value:unknown){await fs.mkdir(path.dirname(file),{recursive:true});const tmp=file+'.'+randomUUID()+'.tmp';try{await fs.writeFile(tmp,JSON.stringify(value),{flag:'wx'});await fs.rename(tmp,file);}finally{await fs.rm(tmp,{force:true});}}
async function archivedRecord(id:string,name:string){return (await archiveIndex(id)).find(r=>r.name===name);}
async function localBackupExists(server:string,name:string){try{await storage.backupPath(server,name);return true;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return false;throw e;}}
async function retireArchive(id:string,record:ArchiveRecord){
 const root=await safeArchiveDestination(path.dirname(record.file));const recovery=await storage.directory(root,'.doal-recovery');const destination=path.join(recovery,record.name+'-'+randomUUID()+'.tar.gz');if(!(await fs.lstat(record.file)).isFile())throw Error('Compressed backup is missing.');await fs.rename(record.file,destination);
 try{await writeArchiveJson(archiveIndexFile(id),(await archiveIndex(id)).filter(r=>r.name!==record.name));}catch(e){await fs.rename(destination,record.file);throw e;}
}
function inside(root:string,target:string){const delta=path.relative(root,target);return !path.isAbsolute(delta)&&delta!=='..'&&!delta.startsWith('..'+path.sep);}
async function safeArchiveDestination(folder:string){
 const target=await fs.realpath(folder);if(!(await fs.lstat(target)).isDirectory())throw Error('Choose a regular directory.');
 for(const server of await loadServers()){const root=await fs.realpath(server.path).catch(()=>path.resolve(server.path));if(inside(root,target))throw Error('Choose a location outside all managed servers.');}
 if(inside(path.resolve(app.getPath('userData')),target))throw Error('Choose a location outside DOAL application data.');return target;
}
ipcMain.handle('backups:archive-location',async(_event,id:string)=>{getServer(id,await loadServers());return readArchiveSettings(id);});
storageAction('backups:archive-settings',async(event,id:string,mode:string)=>{
 getServer(id,await loadServers());const file=backupArchiveSettings(id);
 if(mode==='clear'){await fs.rm(file,{force:true});return {ok:true,destination:'',compressedOnly:false};}
 if(mode==='compressed-only'||mode==='copy'){const settings=await readArchiveSettings(id);if(!settings.destination)throw Error('Choose an archive location first.');const next={...settings,compressedOnly:mode==='compressed-only'};await writeArchiveJson(file,next);return {ok:true,...next};}
 if(mode!=='choose')throw Error('Unknown backup setting.');const owner=BrowserWindow.fromWebContents(event.sender);if(!owner)throw Error('No active window.');const choice=await dialog.showOpenDialog(owner,{title:'Choose automatic compressed backup destination',properties:['openDirectory']});if(choice.canceled)return {ok:false,cancelled:true};
 const destination=await safeArchiveDestination(choice.filePaths[0]);const settings={destination,compressedOnly:(await readArchiveSettings(id)).compressedOnly};await writeArchiveJson(file,settings);return {ok:true,...settings};
});
storageAction('backups:import-archive',async(event,id:string)=>{
 const server=getServer(id,await loadServers());const owner=BrowserWindow.fromWebContents(event.sender);if(!owner)throw Error('No active window.');const choice=await dialog.showOpenDialog(owner,{title:'Import verified DOAL backup archive',properties:['openFile'],filters:[{name:'Compressed tar',extensions:['gz','tgz']}]});if(choice.canceled)return {ok:false,cancelled:true};
 return importBackupArchive(server.path,choice.filePaths[0]);
});
storageAction('backups:create',async(_event,id,options)=>{
 const server=getServer(id,await loadServers());const result=await storage.snapshot(server.path,options);
 try{const settings=await readArchiveSettings(id);if(settings.destination){const destination=await safeArchiveDestination(settings.destination);const record=await compressedCopy(server.path,result.name,destination);if(settings.compressedOnly){await writeArchiveJson(archiveIndexFile(id),[...(await archiveIndex(id)),record]);await fs.rm(await storage.backupPath(server.path,result.name),{recursive:true,force:true});}return {...result,compressed:record.file};}}
 catch(e){return {...result,warning:'Local backup created, but compressed copy failed: '+String(e)};}
 return result;
});
storageAction('backups:export',async(event,id,name)=>{
 const server=getServer(id,await loadServers()); const record=await archivedRecord(id,name);
 if(record)await checkArchive(server.path,record);else await storage.verifyBackupIntegrity(await storage.backupPath(server.path,name));
 const owner=BrowserWindow.fromWebContents(event.sender); if(!owner)throw Error('No active window.');
 const choice=await dialog.showOpenDialog(owner,{title:'Choose compressed backup export folder',properties:['openDirectory']});
 if(choice.canceled)return {ok:false,cancelled:true};
 const destination=path.join(choice.filePaths[0],name+'.tar.gz');
 const relative=path.relative(server.path,destination);
 if(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep))throw Error('Export outside the server folder.');
 await storage.absent(destination);
 const folder=await safeArchiveDestination(choice.filePaths[0]);if(record)await fs.copyFile(record.file,path.join(folder,name+'.tar.gz'),fs.constants.COPYFILE_EXCL);else await compressedCopy(server.path,name,folder);
 return {ok:true};
});
storageAction('backups:restore',async(_event,id,name)=>{const server=getServer(id,await loadServers());const record=await archivedRecord(id,name);return record?restoreArchive(server.path,record):storage.restore(server.path,name);});
storageAction('backups:verify',async(_event,id,name)=>{
 const server=getServer(id,await loadServers());const record=await archivedRecord(id,name);if(record)await checkArchive(server.path,record);else await storage.verifyBackupIntegrity(await storage.backupPath(server.path,name));
 return {ok:true}
})
storageAction('backups:delete',async(_event,id,name)=>{
 const server=getServer(id,await loadServers())
 const record=await archivedRecord(id,name);if(record)await retireArchive(id,record);if(await localBackupExists(server.path,name))await storage.archive(server.path,await storage.backupPath(server.path,name));else if(!record)throw Error('Backup not found.');
 return {ok:true}
})
// ========== PLAYER LISTS ==========
ipcMain.handle('players:get', async (_event, serverId: string) => {
  const server = getServer(serverId, await loadServers());

  const readList = async (fileName: string) => {
    try {
      const data = JSON.parse(
        await fs.readFile(await resolveDOALFilePath(server.path, fileName), 'utf8'),
      );
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  };

  const [whitelist, operators, bannedPlayers] = await Promise.all([
    readList('whitelist.json'),
    readList('ops.json'),
    readList('banned-players.json'),
  ]);

  return { whitelist, operators, bannedPlayers };
});

ipcMain.handle(
  'players:update',
  async (
    _event,
    serverId: string,
    listName: string,
    action: string,
    playerName: string,
  ) => {
    try {
      const server = getServer(serverId, await loadServers());
      if (processes.has(serverId)||launching.has(serverId))
        throw new Error('Stop the server before editing player lists.');

      const files: Record<string, string> = {
        whitelist: 'whitelist.json',
        operators: 'ops.json',
        bannedPlayers: 'banned-players.json',
      };

      const fileName = Object.hasOwn(files, listName) ? files[listName] : undefined;
      if (!fileName) throw new Error('Unsupported player list.');
      if (
        typeof playerName !== 'string' ||
        !/^[a-zA-Z0-9_]{1,16}$/.test(playerName)
      ) {
        throw new Error('Invalid Minecraft username.');
      }
      if (!['add', 'remove'].includes(action))
        throw new Error('Invalid action.');

      const file = await resolveDOALFilePath(server.path, fileName);
      let entries: Array<Record<string, unknown>> = [];

      try {
        const data = JSON.parse(await fs.readFile(file, 'utf8'));
        if (Array.isArray(data)) entries = data;
      } catch {}

      const index = entries.findIndex(
        (item) =>
          typeof item.name === 'string' &&
          item.name.toLowerCase() === playerName.toLowerCase(),
      );

      if (action === 'add' && index === -1) {
        throw new Error(
          'A valid player UUID is required. Add players through the server console or while the server is running.',
        );
      }
      if (action === 'remove' && index !== -1) entries.splice(index, 1);

      await fs.writeFile(file, JSON.stringify(entries, null, 2) + '\n', 'utf8');
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);

// ========== MODS AND PLUGINS ==========



// ========== SERVER SOFTWARE VERSION MANAGEMENT ==========

type DOALSoftwareType = 'vanilla' | 'paper' | 'purpur' | 'fabric' | 'forge' | 'neoforge';

const DOAL_SOFTWARE_USER_AGENT =
  'DOAL-Server-Management/1.0 (https://localhost)';

async function doalFetchJson(url: string): Promise<any> {
  const response = await fetch(url, {
    headers: {
      'User-Agent': DOAL_SOFTWARE_USER_AGENT,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    throw new Error(`Software provider returned HTTP ${response.status}.`);
  }

  return response.json();
}

async function getDOALSoftwareVersions(software: DOALSoftwareType): Promise<{
  versions: string[];
  source: string;
}> {
  if (software === 'forge' || software === 'neoforge') return {versions:await forgeVersions(software),source:software};
  if (software === 'vanilla') {
    const data = await doalFetchJson(
      'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json',
    );

    return {
      versions: data.versions
        .filter((item: any) => item.type === 'release')
        .map((item: any) => item.id),
      source: 'Mojang',
    };
  }

  if (software === 'paper') {
    const data = await doalFetchJson(
      'https://fill.papermc.io/v3/projects/paper',
    );

    return {
      versions: paperVersions(data.versions ?? {}),
      source: 'PaperMC',
    };
  }

  if (software === 'purpur') {
    const data = await doalFetchJson('https://api.purpurmc.org/v2/purpur');

    return {
      versions: [...(data.versions ?? [])].reverse(),
      source: 'Purpur',
    };
  }

  const data = await doalFetchJson(
    'https://meta.fabricmc.net/v2/versions/game',
  );

  return {
    versions: data
      .filter((item: any) => item.stable)
      .map((item: any) => item.version),
    source: 'Fabric',
  };
}

async function getDOALSoftwareDownload(
  software: DOALSoftwareType,
  version: string,
): Promise<{
  url: string;
  fileName: string;
  sha1?: string;
  sha256?: string;
  javaVersion?: number;
  build?: string | number;
}> {
  if (software === 'vanilla') {
    const manifest = await doalFetchJson(
      'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json',
    );

    const entry = manifest.versions.find(
      (item: any) => item.id === version && item.type === 'release',
    );

    if (!entry) throw new Error('Minecraft release version was not found.');

    const metadata = await doalFetchJson(entry.url);
    const download = metadata.downloads?.server;

    if (!download?.url || !download?.sha1) {
      throw new Error('Mojang did not provide a server download and checksum.');
    }

    return {
      url: download.url,
      fileName: `server-vanilla-${version}.jar`,
      sha1: download.sha1,
      javaVersion: metadata.javaVersion?.majorVersion,
    };
  }

  if (software === 'paper') {
    const data = await doalFetchJson(
      `https://fill.papermc.io/v3/projects/paper/versions/${encodeURIComponent(version)}/builds`,
    );

    const builds = Array.isArray(data) ? data : [];
    const build = builds.find((item: any) => item.channel === 'STABLE');

    if (!build) {
      throw new Error(
        'No stable Paper build is available for this Minecraft version.',
      );
    }

    const download = build.downloads?.['server:default'];

    if (!download?.url) {
      throw new Error('Paper did not provide a server download URL.');
    }

    return {
      url: download.url,
      fileName: `server-paper-${version}-${build.id}.jar`,
      sha256: download.checksums?.sha256,
      build: build.id,
    };
  }

  if (software === 'purpur') {
    const data = await doalFetchJson(
      `https://api.purpurmc.org/v2/purpur/${encodeURIComponent(version)}`,
    );

    const build = data.builds?.latest;

    if (!build)
      throw new Error('No Purpur build is available for this version.');

    return {
      url: `https://api.purpurmc.org/v2/purpur/${encodeURIComponent(version)}/${encodeURIComponent(String(build))}/download`,
      fileName: `server-purpur-${version}-${build}.jar`,
      build,
    };
  }

  const loaders = await doalFetchJson(
    `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(version)}`,
  );

  const loader = loaders.find((item: any) => item.loader?.stable);

  if (!loader?.loader?.version) {
    throw new Error(
      'No stable Fabric loader is available for this Minecraft version.',
    );
  }

  const installers = await doalFetchJson(
    'https://meta.fabricmc.net/v2/versions/installer',
  );

  const installer = installers.find((item: any) => item.stable);

  if (!installer?.version) {
    throw new Error('No stable Fabric installer is available.');
  }

  return {
    url:
      `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(version)}` +
      `/${encodeURIComponent(loader.loader.version)}` +
      `/${encodeURIComponent(installer.version)}/server/jar`,
    fileName: `server-fabric-${version}-${loader.loader.version}.jar`,
    build: loader.loader.version,
  };
}

ipcMain.handle('software:versions', async (_event, software: string) => {
  try {
    if (!['vanilla', 'paper', 'purpur', 'fabric', 'forge', 'neoforge'].includes(software)) {
      throw new Error('Unsupported software provider.');
    }

    const result = await getDOALSoftwareVersions(software as DOALSoftwareType);

    return { ok: true, ...result };
  } catch (error) {
    return {
      ok: false,
      versions: [],
      error:
        error instanceof Error ? error.message : 'Unable to retrieve versions.',
    };
  }
});

ipcMain.handle(
  'software:install',
  async (_event, serverId: string, software: string, version: string, activate = false) => {
    if (
      installing.has(serverId) ||
      launching.has(serverId) ||
      processes.has(serverId)
    )
      return {
        ok: false,
        error: 'Stop the server and wait for other operations to finish.',
      };
    installing.add(serverId);
    try {
      const server = getServer(serverId, await loadServers());

      if (!['vanilla', 'paper', 'purpur', 'fabric', 'forge', 'neoforge'].includes(software)) {
        throw new Error('Unsupported software provider.');
      }

      if (
        typeof version !== 'string' ||
        !/^[A-Za-z0-9._-]{1,40}$/.test(version)
      ) {
        throw new Error('Invalid Minecraft version.');
      }

      if(typeof activate!=='boolean')throw Error('Invalid software installation mode.');
      const previous=activate?(await readActiveJarSettings())[serverId]:undefined;
      if(activate){
        if(software==='forge'||software==='neoforge')loaderUpgradeSource(software,previous,version);
        else if(!previous||!/^server-(?:vanilla|paper|purpur|fabric)-[\w.+-]+\.jar$/i.test(previous)||!previous.startsWith('server-'+software+'-'))throw Error('Select an existing DOAL-installed JAR of this provider before upgrading. Cross-provider migrations are not automatic.');
        if(!(await fs.lstat(await resolveDOALFilePath(server.path,previous!))).isFile())throw Error('Previous startup JAR missing.');
      }
      if (software==='forge'||software==='neoforge') {
        const executable=await javaExecutable((await settingsFor(serverId).read()).javaPath);
        const java=await probeJava(executable);
        if(!java.installed)throw Error('Install compatible Java first.');
        const mc=loaderMinecraft(software,version);
        const manifest=await doalFetchJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
        const entry=manifest.versions.find((item:any)=>item.id===mc&&item.type==='release');
        if(!entry)throw Error('Cannot verify Minecraft Java requirement.');
        const meta=await doalFetchJson(entry.url);const major=meta.javaVersion?.majorVersion;
        if(!Number.isInteger(major)||java.majorVersion!==major)throw Error('Select Java '+major+' for this loader version in Launch settings.');
        const log=(text:string)=>sendConsole(serverId,'system',text);
        if(!activate||!previous)return await installForge(server.path,software,version,executable,log);
        if(Date.now()-(companionStates.get(serverId)?.lastSeen??0)<15000)throw Error('Stop the connected server first.');
        const source=loaderUpgradeSource(software,previous,version);
        const launchArgs=await resolveDOALFilePath(server.path,source.args);
        if(!(await fs.lstat(launchArgs)).isFile())throw Error('Previous loader launch arguments missing.');
        const next=software+'-'+version+'-installer.jar';
        const recovery=await storage.snapshot(server.path,{name:'Before loader upgrade',description:previous+' -> '+next});
        const oldRecovery=await readSoftwareRecovery(serverId);
        const result=await publishLoaderUpgrade(server.path,software,version,
          stage=>installForge(stage,software,version,executable,log),async()=>{
          await saveSoftwareRecovery(serverId,{backup:recovery.name,previous,next,at:Date.now()});
          try{await updateStartupJar(serverId,next)}catch(e){
            if(oldRecovery)await saveSoftwareRecovery(serverId,oldRecovery);else await fs.rm(recoveryFile(serverId),{force:true});
            throw e;
          }
        });
        return {...result,javaVersion:major,message:'Loader upgraded. Prior libraries retained; recovery snapshot available.'};
      }
      const download = await getDOALSoftwareDownload(
        software as DOALSoftwareType,
        version,
      );

      if (
        !/^[\w.+-]+\.jar$/i.test(download.fileName) ||
        new URL(download.url).protocol !== 'https:'
      )
        throw Error('Invalid download metadata.');
      const destination = await resolveDOALFilePath(server.path, download.fileName);
      if(!download.javaVersion){
        try{const manifest=await doalFetchJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');const entry=manifest.versions.find((item:any)=>item.id===version&&item.type==='release');if(entry){const metadata=await doalFetchJson(entry.url);if(Number.isInteger(metadata.javaVersion?.majorVersion))download.javaVersion=metadata.javaVersion.majorVersion;}}catch{/* Unknown requirement is not inferred. */}
      }
      if(activate){
        if(!download.javaVersion)throw Error('Cannot verify Java compatibility for this upgrade. Install alongside instead.');
        const java=await probeJava((await settingsFor(serverId).read()).javaPath);if(!java.installed||!java.majorVersion||java.majorVersion<download.javaVersion)throw Error('Select Java '+download.javaVersion+' or newer before upgrading.');
      }

      await fs.access(destination).then(
        () => {
          throw new Error('That software version is already installed.');
        },
        (error) => {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        },
      );

      const recovery=activate?await storage.snapshot(server.path,{name:'Before software upgrade',description:`${previous} -> ${download.fileName}`}):undefined;
      const response = await fetch(download.url, {
        headers: { 'User-Agent': DOAL_SOFTWARE_USER_AGENT },
        signal: AbortSignal.timeout(180000),
      });

      const sizeBytes = await installDownload(server.path, download, response);
      let warning = '';
      if (download.javaVersion && Number.isInteger(download.javaVersion)) {
        try {
          const store = settingsFor(server.id);
          const saved = await store.read();
          const stat = await fs.stat(destination);
          await store.save({
            ...saved,
            requirements: {
              ...saved.requirements,
              [download.fileName]: {
                major: download.javaVersion,
                size: sizeBytes,
                mtime: stat.mtimeMs,
              },
            },
          });
        } catch {
          warning = 'Could not persist the Java requirement.';
        }
      }

      if(recovery&&previous){
        try{await saveSoftwareRecovery(serverId,{backup:recovery.name,previous,next:download.fileName,at:Date.now()});await updateStartupJar(serverId,download.fileName);}
        catch(e){warning+=(warning?' ':'')+'Installed but could not activate: '+String(e);}
      }
      return {
        ok: true,
        fileName: download.fileName,
        software,
        version,
        build: download.build,
        javaVersion: download.javaVersion,
        sizeBytes,
        checksumVerified: Boolean(download.sha1 || download.sha256),
        message: warning,
      };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'Software installation failed.',
      };
    } finally {
      installing.delete(serverId);
    }
  },
);

// ========== MODS, PLUGINS AND SOFTWARE INSPECTION ==========

type DOALJarMetadata = {
  fileName: string;
  category: 'mod' | 'plugin' | 'unknown';
  id: string | null;
  name: string;
  version: string | null;
  description: string | null;
  authors: string[];
  dependencies: string[];
  metadataSource: string | null;
  sizeBytes: number;
  modifiedAt: number;
  warnings: string[];
};

function readJarTextEntries(buffer: Buffer): Map<string, string> {
  const result = new Map<string, string>();
  const minimum = Math.max(0, buffer.length - 65557);
  let endOffset = -1;

  for (let i = buffer.length - 22; i >= minimum; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      endOffset = i;
      break;
    }
  }

  if (endOffset < 0) return result;

  const count = buffer.readUInt16LE(endOffset + 10);
  let cursor = buffer.readUInt32LE(endOffset + 16);

  for (let index = 0; index < count && cursor + 46 <= buffer.length; index++) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) break;

    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);

    const name = buffer
      .subarray(cursor + 46, cursor + 46 + nameLength)
      .toString('utf8');

    if (
      nameLength > 0 &&
      compressedSize <= 2 * 1024 * 1024 &&
      localOffset + 30 <= buffer.length
    ) {
      const wanted =
        name === 'fabric.mod.json' ||
        name === 'quilt.mod.json' ||
        name === 'mcmod.info' ||
        name === 'META-INF/mods.toml' ||
        name === 'META-INF/neoforge.mods.toml' ||
        name === 'plugin.yml' ||
        name === 'paper-plugin.yml' ||
        name === 'META-INF/MANIFEST.MF';

      if (wanted && buffer.readUInt32LE(localOffset) === 0x04034b50) {
        const localNameLength = buffer.readUInt16LE(localOffset + 26);
        const localExtraLength = buffer.readUInt16LE(localOffset + 28);
        const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
        const dataEnd = dataOffset + compressedSize;

        if (dataEnd <= buffer.length) {
          const compressed = buffer.subarray(dataOffset, dataEnd);

          try {
            const data =
              method === 0
                ? compressed
                : method === 8
                  ? inflateRawSync(compressed, { maxOutputLength: 2 * 1024 * 1024 })
                  : null;

            if (data) result.set(name, data.toString('utf8'));
          } catch {
            // Ignore individual unreadable metadata entries.
          }
        }
      }
    }

    cursor += 46 + nameLength + extraLength + commentLength;
  }

  return result;
}

function parseYamlField(content: string, field: string): string | null {
  const match = content.match(
    new RegExp(`^${field}:\\s*["']?([^\\r\\n"']+)`, 'mi'),
  );
  return match?.[1]?.trim() ?? null;
}

async function inspectDOALJar(
  directory: string,
  fileName: string,
  category: 'mod' | 'plugin',
): Promise<DOALJarMetadata> {
  const absolute = path.join(directory, fileName);
  const stat = await fs.stat(absolute);
  const warnings: string[] = [];

  const base: DOALJarMetadata = {
    fileName,
    category,
    id: null,
    name: fileName.replace(/\.jar$/i, ''),
    version: null,
    description: null,
    authors: [],
    dependencies: [],
    metadataSource: null,
    sizeBytes: stat.size,
    modifiedAt: stat.mtimeMs,
    warnings,
  };

  if (stat.size > 150 * 1024 * 1024) {
    warnings.push('Large JAR skipped during metadata inspection.');
    return base;
  }

  const entries = readJarTextEntries(await fs.readFile(absolute));

  const fabric = entries.get('fabric.mod.json');
  const quilt = entries.get('quilt.mod.json');
  const plugin = entries.get('plugin.yml') ?? entries.get('paper-plugin.yml');
  const forge = entries.get('META-INF/mods.toml') ?? entries.get('META-INF/neoforge.mods.toml');
  const legacy = entries.get('mcmod.info');

  try {
    if (fabric || quilt) {
      const data = JSON.parse((fabric ?? quilt)!);
      base.id = data.id ?? null;
      base.name = data.name ?? data.id ?? base.name;
      base.version = String(data.version ?? '') || null;
      base.description = data.description ?? null;
      base.authors = Array.isArray(data.authors)
        ? data.authors.map((author: unknown) =>
            typeof author === 'string' ? author : String((author as { name?: string })?.name ?? ''),
          ).filter(Boolean)
        : [];
      const dependencies = data.depends ?? data.suggests ?? {};
      base.dependencies = Array.isArray(dependencies)
        ? dependencies.map(String)
        : Object.keys(dependencies);
      base.metadataSource = fabric ? 'fabric.mod.json' : 'quilt.mod.json';
    } else if (plugin) {
      base.id = parseYamlField(plugin, 'name');
      base.name = base.id ?? base.name;
      base.version = parseYamlField(plugin, 'version');
      base.description = parseYamlField(plugin, 'description');
      const authors=parseYamlField(plugin,'authors')??parseYamlField(plugin,'author');
      if(authors)base.authors=authors.replace(/[\[\]]/g,'').split(',').map(a=>a.trim()).filter(Boolean);
      const inline=plugin.match(/^depend:[ \t]*\[([^\]]+)\]/mi)?.[1]
      const block=plugin.match(/^depend:[ \t]*\r?\n((?:[ \t]*-[^\r\n]+\r?\n?)*)/mi)?.[1]
      base.dependencies=(inline?inline.split(','):block?.split(/\r?\n/)??[]).map(v=>v.trim().replace(/^-\s*/,'').replace(/["']/g,'')).filter(Boolean)
      base.category = 'plugin';
      base.metadataSource = entries.has('plugin.yml') ? 'plugin.yml' : 'paper-plugin.yml';
    } else if (forge) {
      base.id = forge.match(/modId\s*=\s*["']([^"']+)["']/)?.[1] ?? null;
      base.name = forge.match(/displayName\s*=\s*["']([^"']+)["']/)?.[1] ?? base.name;
      base.version = forge.match(/version\s*=\s*["']([^"']+)["']/)?.[1] ?? null;
      base.metadataSource = entries.has('META-INF/neoforge.mods.toml') ? 'META-INF/neoforge.mods.toml' : 'META-INF/mods.toml';
    } else if (legacy) {
      const data = JSON.parse(legacy);
      const first = Array.isArray(data) ? data[0] : data;
      base.id = first?.modid ?? first?.modId ?? null;
      base.name = first?.name ?? base.name;
      base.version = first?.version ?? null;
      base.description = first?.description ?? null;
      base.metadataSource = 'mcmod.info';
    }
  } catch {
    warnings.push('Metadata exists but could not be parsed.');
  }

  if(typeof base.id!=='string')base.id=null
  if(typeof base.name!=='string')base.name=fileName
  if(typeof base.version!=='string')base.version=null
  if(typeof base.description!=='string')base.description=null
  if (!base.metadataSource) {
    warnings.push('No supported mod/plugin metadata was found in this JAR.');
  }

  return base;
}

ipcMain.handle(
  'ecosystem:scan',
  async (_event, serverId: string) => {
    try {
      const server = getServer(serverId, await loadServers());
      const folders = [
        { name: 'mods', category: 'mod' as const },
        { name: 'plugins', category: 'plugin' as const },
      ];

      const items: DOALJarMetadata[] = [];
      const warnings: string[] = [];

      for (const folder of folders) {
        const directory = await resolveDOALFilePath(server.path,folder.name);

        let entries;
        try {
          entries = await fs.readdir(directory, { withFileTypes: true });
        } catch {
          continue;
        }

        for (const entry of entries) {
          if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.jar')) continue;

          try {
            items.push(await inspectDOALJar(directory, entry.name, folder.category));
          } catch {
            warnings.push(`Could not inspect ${folder.name}/${entry.name}.`);
          }
        }
      }

      const ids = new Map<string, DOALJarMetadata[]>();

      for (const item of items) {
        if (!item.id) continue;
        const key = `${item.category}:${item.id.toLowerCase()}`;
        const existing = ids.get(key) ?? [];
        existing.push(item);
        ids.set(key, existing);
      }

      for(const item of items){
       if(item.category==='plugin'){
        for(const dependency of item.dependencies){
         if(!ids.has('plugin:'+dependency.toLowerCase()))item.warnings.push('Required plugin not detected: '+dependency)
        }
       }
      }
      for (const duplicates of ids.values()) {
        if (duplicates.length > 1) {
          for (const item of duplicates) {
            item.warnings.push('Duplicate mod/plugin identifier detected.');
          }
        }
      }

      const rootEntries = await fs.readdir(server.path, { withFileTypes: true });
      const serverJars = rootEntries
        .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.jar'))
        .map((entry) => entry.name);

      const detectedSoftware = serverJars.map((fileName) => {
        const lower = fileName.toLowerCase();
        if (lower.includes('neoforge')) return 'NeoForge';
        if (lower.includes('forge')) return 'Forge';
        if (lower.includes('fabric')) return 'Fabric';
        if (lower.includes('paper')) return 'Paper';
        if (lower.includes('spigot')) return 'Spigot';
        if (lower.includes('purpur')) return 'Purpur';
        return 'Unknown';
      });

      const software = detectedSoftware.find((name) => name !== 'Unknown') ?? 'Unknown';

      for (const item of items) {
        if (item.category === 'mod' && ['Paper', 'Spigot', 'Purpur'].includes(software)) {
          item.warnings.push('This server appears to use plugin-oriented software; mods may require a compatible hybrid server.');
        }
        if (item.category === 'plugin' && ['Fabric', 'Forge', 'NeoForge'].includes(software)) {
          item.warnings.push('This server appears to use mod-loader software; plugins may require a compatible hybrid server.');
        }
      }

      return {
        ok: true,
        software,
        serverJars,
        items,
        warnings,
        summary: {
          mods: items.filter((item) => item.category === 'mod').length,
          plugins: items.filter((item) => item.category === 'plugin').length,
          unknown: items.filter((item) => !item.metadataSource).length,
          duplicates: [...ids.values()].filter((group) => group.length > 1).length,
        },
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to inspect server ecosystem.',
        items: [],
        warnings: [],
      };
    }
  },
);

async function getRepositoryTarget(id: string) {
  const server = getServer(id, await loadServers());
  const detection = await detectServer(server);
  return {server, target: repositoryTarget(detection.software, detection.minecraftVersion)};
}
ipcMain.handle('repository:search', async (_event, id: string, query: string) => {
  try {
    const {target} = await getRepositoryTarget(id);
    const data = await repositoryJson(searchPath(target, query)) as {hits?: unknown[]};
    const projects = (data.hits ?? []).flatMap((value) => {
      const p = value as Record<string, unknown>;
      if (!p || typeof p.project_id !== 'string' || !/^[a-zA-Z0-9]{1,32}$/.test(p.project_id)) return [];
      return [{id:p.project_id,title:String(p.title ?? ''),description:String(p.description ?? ''),author:String(p.author ?? '')}];
    });
    return {ok:true,target,projects};
  } catch(e) { return {ok:false,error:String(e)}; }
});
async function repositoryVersions(id: string, project: string) {
  const {server,target} = await getRepositoryTarget(id);
  const params = new URLSearchParams({loaders:JSON.stringify([target.loader]),game_versions:JSON.stringify([target.version])});
  const data = await repositoryJson('/project/'+repositoryId(project)+'/version?'+params);
  return {server,target,versions:releases(data,target)};
}
ipcMain.handle('repository:versions', async (_event,id:string,project:string) => {
  try { return {ok:true,versions:(await repositoryVersions(id,project)).versions}; }
  catch(e) { return {ok:false,error:String(e)}; }
});
async function checkRepositoryConflicts(root:string,planned:{project:string;id:string}[],excluded=new Set<string>()){
 const entries=(await fs.readdir(root,{withFileTypes:true})).filter(e=>e.isFile()&&/\.jar$/i.test(e.name)&&!excluded.has(e.name.toLowerCase()));
 if(entries.length>100)throw Error('Compatibility scan limit exceeded (100 existing JARs).');
 const installed:CompatibilityRelease[]=[];let unknown=0;
 for(const entry of entries){const file=path.join(root,entry.name);const stat=await fs.lstat(file);if(!stat.isFile()||stat.size>512*1024*1024){unknown++;continue;}const hash=createHash('sha1').update(await fs.readFile(file)).digest('hex');try{installed.push(compatibilityRelease(await repositoryJson('/version_file/'+hash+'?algorithm=sha1')));}catch{unknown++;}}
 const releases:CompatibilityRelease[]=[];for(const item of planned){const release=compatibilityRelease(await repositoryJson('/version/'+repositoryId(item.id)));if(release.id!==item.id||release.project!==item.project)throw Error('Compatibility metadata mismatch.');releases.push(release);}
 assertRepositoryCompatibility(releases,installed);return unknown;
}
storageAction('repository:install', async (_event,id:string,project:string,version:string) => {
  const {server,target,versions} = await repositoryVersions(id,project);
  const release = versions.find(v=>v.id===repositoryId(version));
  if (!release) throw Error('Release is no longer compatible or available.');
  const plan = await dependencyPlan(project,version,target);
  const folder = target.category==='mod'?'mods':'plugins';
  const root = await resolveDOALFilePath(server.path,folder);
  await fs.mkdir(root,{recursive:true});
  const unknownCompatibility=await checkRepositoryConflicts(root,plan);
  const created: string[] = [];
  let sizeBytes = 0;
  try {
    for (const item of plan) {
      const destination = await resolveDOALFilePath(server.path,folder+'/'+item.fileName);
      const existing = await fs.lstat(destination).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
      if (existing) {
        if (!existing.isFile() || existing.size > 512*1024*1024 || createHash('sha1').update(await fs.readFile(destination)).digest('hex') !== item.sha1.toLowerCase()) throw Error('Existing file conflicts: '+item.fileName);
        continue;
      }
      const response = await fetch(item.url,{signal:AbortSignal.timeout(120000),redirect:'error'});
      sizeBytes += await installDownload(root,item,response);
      created.push(destination);
    }
  } catch(error) {
    for (const file of created.reverse()) await fs.unlink(file);
    throw error;
  }
  return {ok:true,fileName:release.fileName,sizeBytes,warning:unknownCompatibility?`${unknownCompatibility} installed JARs could not be checked for declared conflicts.`:undefined};
});

async function findRepositoryUpdates(id: string) {
  const {server,target} = await getRepositoryTarget(id);
  const folder = target.category === 'mod' ? 'mods' : 'plugins';
  const root = await resolveDOALFilePath(server.path,folder);
  const entries = await fs.readdir(root,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
  const updates: RepositoryUpdate[] = [];
  const skipped: string[] = [];
  for (const entry of entries.filter(e=>e.isFile() && /^[\w.+-]+\.jar$/i.test(e.name)).slice(0,100)) {
    try {
      const file = await resolveDOALFilePath(server.path,folder+'/'+entry.name);
      const stat = await fs.lstat(file);
      if (!stat.isFile() || stat.size > 512*1024*1024) throw Error('Unsupported file');
      const sha1 = createHash('sha1').update(await fs.readFile(file)).digest('hex');
      const current = await repositoryJson('/version_file/'+sha1+'?algorithm=sha1') as {id:string;project_id:string;date_published:string};
      const project = repositoryId(current.project_id);
      const params = new URLSearchParams({loaders:JSON.stringify([target.loader]),game_versions:JSON.stringify([target.version])});
      const data = await repositoryJson('/project/'+project+'/version?'+params);
      const release = selectUpdate(data,target,current.id,current.date_published);
      if (release) updates.push({fileName:entry.name,sha1,project,current:current.id,release});
    } catch { skipped.push(entry.name); }
  }
  return {server,target,folder,root,updates,skipped};
}
ipcMain.handle('repository:updates',async(_event,id:string)=>{
  try { const {updates,skipped}=await findRepositoryUpdates(id);return {ok:true,updates,skipped}; }
  catch(e){return {ok:false,error:String(e)};}
});
storageAction('repository:update',async(_event,id:string,names:string[])=>{
  if(!Array.isArray(names)||!names.length||names.length>100||new Set(names).size!==names.length||names.some(n=>typeof n!=='string'||!/^[-\w.+]+\.jar$/i.test(n))) throw Error('Invalid update selection.');
  const {server,target,folder,root,updates}=await findRepositoryUpdates(id);
  const selected=names.map(name=>{const u=updates.find(v=>v.fileName===name);if(!u)throw Error('Update changed: '+name);return u;});
  const selectedNames = new Set(selected.map(u=>u.fileName.toLowerCase()));
  const installed = new Map<string,string>();
  let unknownInstalled=false;
  const roots: PlannedRelease[]=selected.map(u=>({...u.release,project:u.project}));
  const plans: PlannedRelease[][]=[];
  if(selected.some(u=>u.release.required)) {
    const entries=await fs.readdir(root,{withFileTypes:true});
    for(const entry of entries) {
      if(!entry.isFile()||!/\.jar$/i.test(entry.name)||selectedNames.has(entry.name.toLowerCase())) continue;
      const file=await resolveDOALFilePath(server.path,folder+'/'+entry.name);
      const info=await fs.lstat(file);
      if(!info.isFile()||info.size>512*1024*1024){unknownInstalled=true;continue;}
      const hash=createHash('sha1').update(await fs.readFile(file)).digest('hex');
      try {
        const version=await repositoryJson('/version_file/'+hash+'?algorithm=sha1') as {project_id:string};
        const project=repositoryId(version.project_id);
        if(installed.has(project)&&installed.get(project)!==hash) throw Error('Multiple installed versions of '+project);
        installed.set(project,hash);
      } catch {unknownInstalled=true;}
    }
    for(const u of selected) if(u.release.required) plans.push(await dependencyPlan(u.project,u.release.id,target));
  }
  const missing=missingUpdateDependencies(plans,roots,installed,unknownInstalled);
  const unknownCompatibility=await checkRepositoryConflicts(root,[...roots,...missing],selectedNames);
  const added:string[]=[];
  const staged=await fs.mkdtemp(path.join(root,'.doal-update-'));
  const moved: {original:string;backup:string;destination:string;published:boolean}[]=[];
  try {
    for(const u of selected){
      const response=await fetch(u.release.url,{signal:AbortSignal.timeout(120000),redirect:'error'});
      await installDownload(staged,u.release,response);
    }
    for(const item of missing){
      const destination=await resolveDOALFilePath(server.path,folder+'/'+item.fileName);
      await storage.absent(destination);
      const response=await fetch(item.url,{signal:AbortSignal.timeout(120000),redirect:'error'});
      await installDownload(staged,item,response);
    }
    for(const u of selected){
      const original=await resolveDOALFilePath(server.path,folder+'/'+u.fileName);
      const destination=await resolveDOALFilePath(server.path,folder+'/'+u.release.fileName);
      if(createHash('sha1').update(await fs.readFile(original)).digest('hex')!==u.sha1)throw Error('Installed file changed.');
      const backup=original+'.disabled-'+randomUUID();
      await fs.rename(original,backup);
      const record={original,backup,destination,published:false};moved.push(record);
      await fs.link(path.join(staged,u.release.fileName),destination);record.published=true;
    }
    for(const item of missing){
      const destination=await resolveDOALFilePath(server.path,folder+'/'+item.fileName);
      await fs.link(path.join(staged,item.fileName),destination);added.push(destination);
    }
    return {ok:true,count:moved.length,warning:unknownCompatibility?`${unknownCompatibility} installed JARs could not be checked for declared conflicts.`:undefined};
  } catch(e){
    for(const file of added.reverse()) await fs.unlink(file);
    for(const m of moved.reverse()){if(m.published)await fs.unlink(m.destination);await fs.rename(m.backup,m.original);}
    throw e;
  } finally {await fs.rm(staged,{recursive:true,force:true});}
});

// ========== GENERAL SERVER FILE MANAGER ==========

type DOALFileEntry = {
  name: string;
  path: string;
  type: 'file' | 'directory';
  size: number;
  modifiedAt: number;
};

async function resolveDOALFilePath(
  serverPath: string,
  relativePath: string,
): Promise<string> {
  if (typeof relativePath !== 'string' || relativePath.includes('\0')) {
    throw new Error('Invalid file path.');
  }

  const root = path.resolve(serverPath);
  const target = path.resolve(root, relativePath || '.');
  const relative = path.relative(root, target);

  if (
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new Error('Access outside the server folder is not allowed.');
  }

  const rootInfo = await fs.lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw Error('The server folder must be a regular directory.');
  let current = root;
  const segments = relative.split(path.sep).filter(Boolean);
  if(segments.some(segment=>/[:]|[. ]$/.test(segment)||/^\.doal-(backups|recovery)$/i.test(segment)))throw Error('Reserved storage path.');
  if ((segments[0]?.toLowerCase() === 'plugins' && segments[1]?.toLowerCase() === 'doalcompanion') ||
      (segments[0]?.toLowerCase() === 'config' && /^doal-companion\.properties(?:\.|$)/i.test(segments[1] ?? '')))
    throw new Error('Companion credentials are managed from the Companion tab.');

  for (const segment of segments) {
    current = path.join(current, segment);

    try {
      const stat = await fs.lstat(current);
      if (stat.isSymbolicLink()) {
        throw new Error('Symbolic links are not supported by the file manager.');
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      break;
    }
  }

  return target;
}

async function assertFileManagerWritable(serverId: string): Promise<ManagedServer> {
  const server = getServer(serverId, await loadServers());

  if (launching.has(serverId)|| processes.has(serverId)) {
    throw new Error('Stop the server before modifying its files.');
  }

  return server;
}

function managedFile(server:string,relative:string){
 if(typeof relative!=='string'||path.isAbsolute(relative)||relative.split(/[\\/]/).some(item=>item==='..'||item==='.'||/^\.doal-/i.test(item)))throw Error('Invalid server relative path.')
 return resolveDOALFilePath(server,relative)
}
// Transfers stage data under a private temporary directory. Host paths are never provided by the remote peer.
function validateRemoteTarget(kind:TransferKind,value:unknown){
 if(kind==='import-backup')return 'backup.tar.gz';
 if(kind==='export-backup'){if(typeof value!=='string'||!/^backup-[a-zA-Z0-9-]+$/.test(value))throw Error('Invalid backup name.');return value;}
 remotePath(value);if(kind==='import-world'||kind==='export-world'){if(value.includes('/'))throw Error('Choose a world folder name.');return validateWorldName(value);}
 return value;
}
async function checkRemoteTree(server:ManagedServer,absolute:string,relative:string){
 let count=0,total=0;
 async function walk(p:string,r:string){remotePath(r);await managedFile(server.path,r);const info=await fs.lstat(p);if(++count>250000||(!info.isFile()&&!info.isDirectory()))throw Error('Unsupported transfer tree.');if(info.isFile()){total+=info.size;if(total>MAX_EXPANDED)throw Error('Folder exceeds 1 GiB expanded size.');}else for(const child of await fs.readdir(p))await walk(path.join(p,child),r+'/'+child);}
 await walk(absolute,relative);
}
async function remotePrepareDownload(server:ManagedServer,kind:TransferKind,target:string,file:string,permitted:()=>boolean){
 const id=server.id;if(!permitted())throw Error('Your access changed.');
 if(kind==='download-file'){
  const source=await managedFile(server.path,target);const info=await fs.lstat(source);if(!info.isFile()||info.size>MAX_TRANSFER)throw Error('Choose a regular file up to 512 MiB.');
  await fs.copyFile(source,file,fs.constants.COPYFILE_EXCL);const after=await fs.lstat(source);if(after.size!==info.size||after.mtimeMs!==info.mtimeMs)throw Error('File changed during transfer.');return;
 }
 if(installing.has(id)||launching.has(id)||processes.has(id))throw Error('Stop the server before preparing an archive.');installing.add(id);
 try{
  if(kind==='export-backup'){
   const record=await archivedRecord(id,target);if(record){if(record.compressedBytes>MAX_TRANSFER||record.totalBytes>MAX_EXPANDED)throw Error('Backup exceeds remote transfer limit.');await checkArchive(server.path,record,MAX_EXPANDED);await fs.copyFile(record.file,file,fs.constants.COPYFILE_EXCL);}else{const source=await storage.backupPath(server.path,target);await storage.verifyBackupIntegrity(source);await createArchive(source,file,undefined,true,MAX_EXPANDED);}return;
  }
  const source=await managedFile(server.path,target);if(!(await fs.lstat(source)).isDirectory())throw Error('Choose a folder.');if(kind==='export-world')await validateWorldFolder(source);await checkRemoteTree(server,source,target);if(!permitted())throw Error('Your access changed.');await createArchive(source,file,undefined,true,MAX_EXPANDED);
 }finally{installing.delete(id);}
}
async function remotePublishUpload(server:ManagedServer,kind:TransferKind,target:string,file:string,permitted:()=>boolean){
 const id=server.id;if(!permitted())throw Error('Your access changed.');if(installing.has(id)||launching.has(id)||processes.has(id))throw Error('Stop the server before publishing an upload.');installing.add(id);
 try{
  if(kind==='import-backup')return await importBackupArchive(server.path,file,MAX_EXPANDED,permitted);
  const destination=await managedFile(server.path,target);await storage.absent(destination);const stage=path.join(path.dirname(destination),'.doal-remote-'+randomUUID());
  try{
   if(kind==='upload-file'){await fs.copyFile(file,stage,fs.constants.COPYFILE_EXCL);if(!permitted())throw Error('Your access changed.');await managedFile(server.path,target);await fs.link(stage,destination);}
   else{await extractArchive(file,stage,undefined,MAX_EXPANDED);if(kind==='import-world')await validateWorldFolder(stage);const inspect=async(p:string,r:string)=>{for(const name of await fs.readdir(p)){const rel=r+'/'+name;remotePath(rel);await managedFile(server.path,rel);const child=path.join(p,name);if((await fs.lstat(child)).isDirectory())await inspect(child,rel);}};await inspect(stage,target);if(!permitted())throw Error('Your access changed.');await storage.absent(destination);await fs.rename(stage,destination);}
   return {ok:true,name:target};
  }finally{await fs.rm(stage,{recursive:true,force:true});}
 }finally{installing.delete(id);}
}
const fileProgress=new Map<string,{done:number;total:number}>();
ipcMain.handle('files:progress',async(_event,id:string)=>fileProgress.get(id)??null);
storageAction('files:archive',async(_event,id:string,mode:string,relative:string,target:string)=>{
 const server=await assertFileManagerWritable(id);const source=await managedFile(server.path,relative);const dest=await managedFile(server.path,target);
 if(source===path.resolve(server.path)||dest===path.resolve(server.path)||inside(source,dest))throw Error('Choose a separate destination inside the server.');
 const progress=(done:number,total:number)=>fileProgress.set(id,{done,total});
 const stage=path.join(path.dirname(dest),'.doal-archive-'+randomUUID());
 try{await storage.absent(dest);if(mode==='create'){if(!dest.endsWith('.tar.gz'))throw Error('Use a .tar.gz destination.');await createArchive(source,dest,progress);}
 else if(mode==='extract'){await extractArchive(source,stage,progress);await storage.absent(dest);await fs.rename(stage,dest);}else throw Error('Unknown archive operation.');return {ok:true};}
 finally{fileProgress.delete(id);await fs.rm(stage,{recursive:true,force:true}).catch(()=>{});}
});
storageAction('files:transfer',async(event,id,mode,relative,target)=>{
 const server=await assertFileManagerWritable(id)
 if(!['import','import-folder','export','move','copy'].includes(mode)||typeof relative!=='string'||typeof target!=='string')throw Error('Invalid transfer.')
 let source=await managedFile(server.path,relative)
 let destination=await managedFile(server.path,target)
 if(mode==='import'||mode==='import-folder'||mode==='export'){
   const owner=BrowserWindow.fromWebContents(event.sender)
   if(!owner)throw Error('No active window.')
   const selection=await dialog.showOpenDialog(owner,{title:mode==='import'?'Select file to import':mode==='import-folder'?'Select folder to import':'Choose export destination',properties:[mode==='import'?'openFile':'openDirectory']})
   if(selection.canceled)return {ok:false,cancelled:true}
   if(mode==='import'||mode==='import-folder'){
     source=selection.filePaths[0]
     const stat=await fs.lstat(source)
     if(mode==='import'?!stat.isFile():!stat.isDirectory())throw Error('Select a regular file or directory.')
     destination=await managedFile(server.path,path.join(target,path.basename(source)))
   }else{
     destination=path.join(selection.filePaths[0],path.basename(source))
     const delta=path.relative(server.path,destination)
     if(!delta.startsWith('..'+path.sep)&&!path.isAbsolute(delta))throw Error('Export outside this server folder.')
   }
 }
 if(path.resolve(source)===path.resolve(server.path)||path.resolve(destination)===path.resolve(server.path))throw Error('Choose an item within the server.')
 const relativeDestination=path.relative(source,destination)
 if(!relativeDestination||(!relativeDestination.startsWith('..'+path.sep)&&relativeDestination!=='..'&&!path.isAbsolute(relativeDestination)))throw Error('Cannot copy an item into itself.')
 await storage.absent(destination)
 if(!(await fs.stat(path.dirname(destination))).isDirectory())throw Error('Destination directory unavailable.')
 if(mode==='move')await fs.rename(source,destination)
 else {
   const stage=path.join(path.dirname(destination),'.doal-copy-'+randomUUID())
   try{
     await copyWithProgress(source,stage,(done,total)=>{fileProgress.set(id,{done,total});});
     await storage.absent(destination)
     await fs.rename(stage,destination)
   }finally{fileProgress.delete(id);await fs.rm(stage,{recursive:true,force:true}).catch(()=>{})}
 }
 return {ok:true}
})

ipcMain.handle('files:search', async (_event,id:string,query:string)=>{
 try {
  if(typeof query!=='string'||query.trim().length<2||query.length>128)throw Error('Enter 2–128 characters.')
  const server=getServer(id,await loadServers()); const root=await managedFile(server.path,'');
  const entries:DOALFileEntry[]=[]; let visited=0; let truncated=false;
  const walk=async(dir:string,depth:number):Promise<void>=>{
   if(depth>32){truncated=true;return}
   for await(const entry of await fs.opendir(dir)){
    if(++visited>20000||entries.length>=500){truncated=true;break}
    if(entry.isSymbolicLink()||entry.name.toLowerCase().startsWith('.doal-'))continue;
    const absolute=path.join(dir,entry.name); const info=await fs.lstat(absolute);
    if(info.isSymbolicLink()||(!info.isFile()&&!info.isDirectory()))continue;
    const relative=path.relative(root,absolute).split(path.sep).join('/');
    if(entry.name.toLowerCase().includes(query.trim().toLowerCase()))entries.push({name:entry.name,path:relative,type:info.isDirectory()?'directory':'file',size:info.isFile()?info.size:0,modifiedAt:info.mtimeMs});
    if(info.isDirectory())await walk(absolute,depth+1);
    if(visited>20000||entries.length>=500){truncated=true;break}
   }
  }; await walk(root,0); return {ok:true,entries,truncated};
 }catch(e){return {ok:false,error:String(e),entries:[]}}
});

storageAction('worlds:seed-config',async(_event,id:string,world:string,seed:string)=>{
 const server=getServer(id,await loadServers());if(typeof seed!=='string'||seed.length>128||/[\r\n\x00-\x1f\\]/.test(seed))throw Error('Invalid seed.');
 const name=validateWorldName(world);if(!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,63}$/.test(name))throw Error('Invalid world name.');safeName(name);const directory=await managedFile(server.path,name);await storage.absent(directory);
 const file=await managedFile(server.path,'server.properties');const prior=await fs.readFile(file,'utf8');await storage.snapshot(server.path,{name:'Before configuring new world '+name});
 const newline=prior.includes('\r\n')?'\r\n':'\n';const lines=prior.split(/\r?\n/).filter(line=>!/^\s*level-(?:seed|name)\s*[:=]/.test(line));lines.push('level-name='+name,'level-seed='+seed);
 const tmp=file+'.'+randomUUID()+'.tmp';try{await fs.writeFile(tmp,lines.join(newline),{flag:'wx'});await fs.rename(tmp,file);}finally{await fs.rm(tmp,{force:true});}return {ok:true};
});
storageAction('worlds:duplicate',async(_event,id,source:string,target:string)=>{
 const server=getServer(id,await loadServers());
 const from=await managedFile(server.path,validateWorldName(source));
 const to=await managedFile(server.path,validateWorldName(target));
 await validateWorldFolder(from);
 await storage.absent(to);
 await storage.copyTree(from,to);
 return {ok:true};
});
storageAction('worlds:rename',async(_event,id,source:string,target:string)=>{
 const server=getServer(id,await loadServers());
 for(const name of [source,target])if(typeof name!=='string'||!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,63}$/.test(name)||name.endsWith('.'))throw Error('Invalid world name.');
 if(source===await getActiveWorldName(server.path))throw Error('Switch away from this world first.');
 const from=await managedFile(server.path,source),to=await managedFile(server.path,target);
 if(!(await fs.lstat(from)).isDirectory()||!(await fs.lstat(path.join(from,'level.dat'))).isFile())throw Error('Not a world.');
 await storage.absent(to); await fs.rename(from,to);return {ok:true};
});
async function retainServerBackups(id:string,keep:number){
 const server=getServer(id,await loadServers());if(!Number.isInteger(keep)||keep<1||keep>1000)throw Error('Invalid retention count.');
 const groups=new Map<string,ArchiveRecord[]>();for(const record of await archiveIndex(id)){const key=record.world?'world:'+record.world:'full';const list=groups.get(key)??[];list.push(record);groups.set(key,list);}
 for(const list of groups.values()){list.sort((a,b)=>b.createdAt-a.createdAt);if(list.length>keep)for(const record of list.slice(0,keep))await checkArchive(server.path,record);}
 const result=await storage.retain(server.path,keep);let archived=result.archived;for(const list of groups.values())for(const record of list.slice(keep)){await retireArchive(id,record);archived++;}return {ok:true,archived};
}
storageAction('backups:retain',async(_event,id,keep:number)=>retainServerBackups(id,keep));

ipcMain.handle(
  'files:browse',
  async (_event, serverId: string, relativePath = '') => {
    try {
      const server = getServer(serverId, await loadServers());
      const directory = await managedFile(server.path, relativePath);
      const stat = await fs.lstat(directory);

      if (!stat.isDirectory()) throw new Error('The selected path is not a folder.');

      const entries = await fs.readdir(directory, { withFileTypes: true });
      const result: DOALFileEntry[] = [];

      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;

        if(/^\.doal-(backups|recovery)$/i.test(entry.name))continue;
        const absolute = path.join(directory, entry.name);
        const info = await fs.lstat(absolute);

        result.push({
          name: entry.name,
          path: path.posix.join(relativePath.replace(/\\/g, '/'), entry.name),
          type: entry.isDirectory() ? 'directory' : 'file',
          size: info.isFile() ? info.size : 0,
          modifiedAt: info.mtimeMs,
        });
      }

      return {
        ok: true,
        path: relativePath,
        entries: result.sort((a, b) =>
          a.type === b.type
            ? a.name.localeCompare(b.name)
            : a.type === 'directory' ? -1 : 1,
        ),
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to browse folder.',
        entries: [],
      };
    }
  },
);

ipcMain.handle(
  'files:read-text',
  async (_event, serverId: string, relativePath: string) => {
    try {
      const server = getServer(serverId, await loadServers());
      const target = await managedFile(server.path, relativePath);
      const stat = await fs.lstat(target);

      if (!stat.isFile()) throw new Error('The selected path is not a file.');
      if (stat.size > 2 * 1024 * 1024) {
        throw new Error('Files larger than 2 MB cannot be opened in the text editor.');
      }

      const content = await fs.readFile(target, 'utf8');
      if(/^\s*(?:rcon\.password|token|password|secret)\s*[:=]\s*\S/im.test(content))throw Error('This file has credential fields. Use a trusted local editor.');
      if(content.includes('\0')||content.includes('\uFFFD'))throw Error('Only UTF-8 text files can be edited.');

      return { ok: true, content, size: stat.size };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to read file.',
      };
    }
  },
);

storageAction(
  'files:write-text',
  async (_event, serverId: string, relativePath: string, content: string,expected?:string) => {
    try {
      const server = await assertFileManagerWritable(serverId);

      if (typeof content !== 'string' || Buffer.byteLength(content, 'utf8') > 2 * 1024 * 1024) {
        throw new Error('Text content is invalid or exceeds the 2 MB limit.');
      }

      const target = await managedFile(server.path, relativePath);
      const stat = await fs.lstat(target);

      if (!stat.isFile()) throw new Error('The selected path is not a file.');

      if(stat.size>2097152)throw Error('File exceeds 2 MB.')
      const original=await fs.readFile(target,'utf8')
      if(stat.size>2097152||original.includes('\0')||original.includes('\uFFFD'))throw Error('Only UTF-8 files up to 2 MB can be edited.')
      if(expected!==undefined&&expected!==original)throw Error('File changed on disk. Reopen before saving.')
      if(target.toLowerCase().endsWith('.json'))JSON.parse(content.replace(/^\uFEFF/,''))
      const recovery=await storage.directory(server.path,'.doal-recovery')
      await fs.copyFile(target,path.join(recovery,randomUUID()+'-'+path.basename(target)),fs.constants.COPYFILE_EXCL)
      const temporary=target+'.doal-tmp-'+randomUUID();
      try {
        await fs.writeFile(temporary, content, 'utf8');
        await fs.rename(temporary, target);
      } catch (error) {
        await fs.rm(temporary, { force: true }).catch(() => {});
        throw error;
      }

      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to save file.',
      };
    }
  },
);

storageAction(
  'files:create',
  async (_event, serverId: string, relativePath: string, kind: 'file' | 'directory') => {
    try {
      const server = await assertFileManagerWritable(serverId);
      const target = await managedFile(server.path, relativePath);

      if (target === path.resolve(server.path)) {
        throw new Error('Choose a name inside the server folder.');
      }

      if (kind === 'directory') {
        await fs.mkdir(target);
      } else if (kind === 'file') {
        await fs.writeFile(target, '', { flag: 'wx' });
      } else {
        throw new Error('Invalid item type.');
      }

      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to create item.',
      };
    }
  },
);

storageAction(
  'files:rename',
  async (_event, serverId: string, relativePath: string, newName: string) => {
    try {
      const server = await assertFileManagerWritable(serverId);

      if (
        typeof newName !== 'string' ||
        !newName.trim() ||
        newName === '.' ||
        newName === '..' ||
        /[<>:"/\\|?*\x00-\x1F]/.test(newName)
      ) {
        throw new Error('Enter a valid file or folder name.');
      }

      const source = await managedFile(server.path, relativePath);
      if(source===path.resolve(server.path))throw Error('Cannot rename the server folder.');
      const sourceStat = await fs.lstat(source);
      if (!sourceStat.isFile() && !sourceStat.isDirectory()) {
        throw new Error('Unsupported item type.');
      }

      const destination = await managedFile(
        server.path,
        path.posix.join(path.posix.dirname(relativePath.replace(/\\/g, '/')), newName),
      );

      await storage.absent(destination);
      await fs.rename(source, destination);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to rename item.',
      };
    }
  },
);

storageAction(
  'files:delete',
  async (_event, serverId: string, relativePath: string) => {
    try {
      const server = await assertFileManagerWritable(serverId);
      const target = await managedFile(server.path, relativePath);

      if (target === path.resolve(server.path)) {
        throw new Error('The server folder itself cannot be deleted.');
      }

      const stat = await fs.lstat(target);
      if (!stat.isFile() && !stat.isDirectory()) {
        throw new Error('Unsupported item type.');
      }

      await storage.archive(server.path,target);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to delete item.',
      };
    }
  },
);

ipcMain.handle('files:list', async (_event, serverId: string) => {
  const server = getServer(serverId, await loadServers());
  const result: Record<string, string[]> = { mods: [], plugins: [] };

  for (const folder of ['mods', 'plugins']) {
    try {
      const entries = await fs.readdir(await resolveDOALFilePath(server.path,folder), {
        withFileTypes: true,
      });
      result[folder] = entries
        .filter(
          (entry) =>
            entry.isFile() && entry.name.toLowerCase().endsWith('.jar'),
        )
        .map((entry) => entry.name);
    } catch {}
  }

  return result;
});

ipcMain.handle('files:add', async (event, serverId: string, folder: string) => {
  try {
    const server = getServer(serverId, await loadServers());
    if (processes.has(serverId)||launching.has(serverId))
      throw new Error('Stop the server before adding mods or plugins.');
    if (!['mods', 'plugins'].includes(folder))
      throw new Error('Invalid destination folder.');

    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window) throw new Error('Application window unavailable.');

    const result = await dialog.showOpenDialog(window, {
      title: 'Select mod or plugin JAR files',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Java files', extensions: ['jar'] }],
    });

    if (result.canceled || result.filePaths.length === 0)
      return { ok: true, cancelled: true };

    if (launching.has(serverId)||installing.has(serverId) || processes.has(serverId)) throw new Error('Server is busy.');
    const destination = await resolveDOALFilePath(server.path, folder);
    await fs.mkdir(destination, { recursive: true });

    for (const sourceFile of result.filePaths) {
      if (path.extname(sourceFile).toLowerCase() !== '.jar') continue;
      await fs.copyFile(
        sourceFile,
        path.join(destination, path.basename(sourceFile)),
        fs.constants.COPYFILE_EXCL,
      );
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
});

ipcMain.handle(
  'files:remove',
  async (_event, serverId: string, folder: string, fileName: string) => {
    try {
      const server = getServer(serverId, await loadServers());
      if (launching.has(serverId)||installing.has(serverId) || processes.has(serverId))
        throw new Error('Stop the server before removing mods or plugins.');
      if (!['mods', 'plugins'].includes(folder))
        throw new Error('Invalid folder.');
      if (
        typeof fileName !== 'string' ||
        path.basename(fileName) !== fileName ||
        !fileName.toLowerCase().endsWith('.jar')
      ) {
        throw new Error('Invalid JAR file name.');
      }

      const target = await resolveDOALFilePath(server.path, path.join(folder,fileName));
      await fs.rename(target, target+'.disabled-'+randomUUID());
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);


// ========== ADVANCED SERVER MANAGEMENT ==========

registryAction(
  'servers:rename',
  async (_event, serverId: string, newName: string) => {
    try {
      if (
        typeof newName !== 'string' ||
        !newName.trim() ||
        newName.trim().length > 64 ||
        /[\r\n\0]/.test(newName)
      ) {
        throw new Error('Enter a valid server name (1-64 characters).');
      }

      if (
        processes.has(serverId) ||
        launching.has(serverId) ||
        installing.has(serverId)
      ) {
        throw new Error('Stop the server before renaming it.');
      }

      const servers = await loadServers();
      const server = getServer(serverId, servers);
      server.name = newName.trim();

      await saveServers(servers);
      return { ok: true, server };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },
);

registryAction('servers:remove', async (_event, serverId: string) => {
  try {
    if (
      processes.has(serverId) ||
      launching.has(serverId) ||
      installing.has(serverId)
    ) {
      throw new Error('Stop the server before removing it from DOAL.');
    }

    const servers = await loadServers();
    getServer(serverId, servers);

    const updated = servers.filter((server) => server.id !== serverId);
    await saveServers(updated);
    companionStates.delete(serverId);
    sessions.delete(serverId);
    companionFrames.delete(serverId);
    sharedFrames.clear(serverId);
    runtimeStates.delete(serverId);
    remoteConsole.delete(serverId);
    consolePlayers.delete(serverId);
    playerLogBuffers.delete(serverId);
    lastLifecycle.delete(serverId);

    return {
      ok: true,
      message: 'Server removed from DOAL. Its files were not deleted.',
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
});

registryAction('servers:reconnect', async (event, serverId: string) => {
  try {
    if (
      processes.has(serverId) ||
      launching.has(serverId) ||
      installing.has(serverId)
    ) {
      throw new Error('Stop the server before reconnecting its folder.');
    }

    const servers = await loadServers();
    const server = getServer(serverId, servers);
    const window = BrowserWindow.fromWebContents(event.sender);

    if (!window) throw new Error('Application window unavailable.');

    const result = await dialog.showOpenDialog(window, {
      title: 'Locate the moved Minecraft server folder',
      properties: ['openDirectory'],
    });

    if (result.canceled || !result.filePaths[0]) {
      return { ok: false, cancelled: true };
    }

    const selectedPath = path.resolve(result.filePaths[0]);
    const stat = await fs.stat(selectedPath);

    if (!stat.isDirectory()) {
      throw new Error('The selected location is not a folder.');
    }

    const duplicate = servers.find(
      (item) =>
        item.id !== serverId &&
        path.resolve(item.path).toLowerCase() === selectedPath.toLowerCase(),
    );

    if (duplicate) {
      throw new Error('That folder is already connected to another server.');
    }

    if (
      processes.has(serverId) ||
      launching.has(serverId) ||
      installing.has(serverId)
    )
      throw Error('Server is busy.');
    server.path = selectedPath;
    await saveServers(servers);

    return { ok: true, server };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
});

// Companion Bridge
function companionHandle(
  channel: string,
  handler: Parameters<typeof ipcMain.handle>[1],
) {
  ipcMain.handle(channel, (event, ...args) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (
      !owner ||
      !event.senderFrame ||
      event.senderFrame !== owner.webContents.mainFrame
    )
      throw new Error('Unauthorized Companion request.');
    return handler(event, ...args);
  });
  if(remoteReads.has(channel)||remoteWrites.has(channel))remoteHandlers.set(channel,handler);
}

type DOALCompanionStatus = import('./companion').LiveStatus;

type DOALCompanionEvent = {
  serverId: string;
  type: string;
  playerName?: string;
  playerUuid?: string;
  message?: string;
  timestamp: number;
  [key: string]: unknown;
};

type DOALCompanionFrame = {
  serverId: string;
  dataUrl: string;
  updatedAt: number;
};

const installing = new Set<string>();
const sessions = new Map<string, string>();
const pending = new Map<
  string,
  {
    serverId: string;
    session: string;
    command: {
      id: string;
      type: string;
      payload: Record<string, unknown>;
      expiresAt: number;
    };
    finish: (error?: string) => void;
    canDeliver: () => boolean;
    delivered: boolean;
  }
>();
const companionStates = new Map<string, DOALCompanionStatus>();
const companionFrames = new Map<string, DOALCompanionFrame>();
const sharedFrames = new SharedFrames();
let companionToken = '';
let companionPort = 0;
let companionHttpServer: ReturnType<typeof createServer> | null = null;
let companionStartPromise: Promise<void> | null = null;

function getCompanionTokenPath() {
  return path.join(app.getPath('userData'), 'companion-v2.json');
}

async function persistCompanionToken() {
  const tokenPath = getCompanionTokenPath();
  await fs.mkdir(path.dirname(tokenPath), { recursive: true });
  const temporary = `${tokenPath}.${randomUUID()}.tmp`;
  await fs.writeFile(
    temporary,
    JSON.stringify({ token: companionToken, port: companionPort }),
    { mode: 0o600, flag: 'wx' },
  );
  await fs.rename(temporary, tokenPath);
}

async function ensureCompanionToken() {
  if (companionToken) return;

  try {
    const saved = JSON.parse(
      await fs.readFile(getCompanionTokenPath(), 'utf8'),
    );
    if (
      typeof saved.token !== 'string' ||
      !/^[a-f0-9]{64}$/.test(saved.token) ||
      !Number.isInteger(saved.port) ||
      saved.port < 1024 ||
      saved.port > 65535
    )
      throw new Error(
        'Invalid Companion settings. Restore companion-v2.json from backup.',
      );
    companionToken = saved.token;
    companionPort = saved.port;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    companionToken = randomBytes(32).toString('hex');
  }
}

function sendCompanionJson(
  response: ServerResponse,
  status: number,
  value: unknown,
) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(value));
}

async function readCompanionBody(
  request: IncomingMessage,
  maxBytes = 1024 * 1024,
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;

    if (total > maxBytes) {
      throw new Error('Request body is too large.');
    }

    chunks.push(buffer);
  }

  if (total === 0) return {};

  const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Request body must be a JSON object.');
  }

  if (
    (parsed as Record<string, unknown>).serverId !==
    request.headers['x-doal-server']
  )
    throw new Error('Server ID mismatch.');
  return parsed as Record<string, unknown>;
}

function credential(id: string) {
  return createHmac('sha256', companionToken).update(id).digest('hex');
}

function companionRequestAuthorized(request: IncomingMessage, id: string) {
  const header = request.headers.authorization ?? '';
  const supplied = header.startsWith('Bearer ') ? header.slice(7) : '';

  if (!supplied || !companionToken) return false;

  const expectedBuffer = Buffer.from(credential(id));
  const suppliedBuffer = Buffer.from(supplied);

  return (
    expectedBuffer.length === suppliedBuffer.length &&
    timingSafeEqual(expectedBuffer, suppliedBuffer)
  );
}

async function startCompanionBridge(): Promise<void> {
  if (companionStartPromise) return companionStartPromise;

  companionStartPromise = (async () => {
    await ensureCompanionToken();

    const server = createServer(async (request, response) => {
      try {
        const url = new URL(request.url ?? '/', 'http://127.0.0.1');

        if (request.method === 'GET' && url.pathname === '/v1/health') {
          sendCompanionJson(response, 200, {
            ok: true,
            service: 'DOAL Companion Bridge',
            version: 1,
          });
          return;
        }

        const identity = request.headers['x-doal-server'];
        const session = request.headers['x-doal-session'];
        if (
          typeof identity !== 'string' ||
          typeof session !== 'string' ||
          !/^[a-f0-9-]{36}$/.test(session) ||
          !companionRequestAuthorized(request, identity) ||
          !(await loadServers()).some((server) => server.id === identity)
        ) {
          sendCompanionJson(response, 401, {
            ok: false,
            error: 'Unauthorized.',
          });
          return;
        }

        if (request.method === 'POST' && url.pathname === '/v1/register') {
          const body = await readCompanionBody(request);
          const serverId =
            typeof body.serverId === 'string' ? body.serverId : '';

          if (serverId !== identity || serverId.length > 128) {
            sendCompanionJson(response, 400, {
              ok: false,
              error: 'Invalid serverId.',
            });
            return;
          }

          const previous = companionStates.get(serverId);

          const status: DOALCompanionStatus = {
            serverId,
            connected: true,
            serverName:
              typeof body.serverName === 'string'
                ? body.serverName.slice(0, 100)
                : (previous?.serverName ?? null),
            pluginVersion:
              typeof body.pluginVersion === 'string'
                ? body.pluginVersion.slice(0, 40)
                : null,
            lastSeen: Date.now(),
            playersOnline: previous?.playersOnline ?? 0,
          };

          companionStates.set(serverId, status);
          broadcast('companion:status-changed', status);
          sendCompanionJson(response, 200, {
            ok: true,
            pollIntervalMs: 1500,
          });
          return;
        }

        if (request.method === 'POST' && url.pathname === '/v1/heartbeat') {
          const body = await readCompanionBody(request, 2 * 1024 * 1024);
          const serverId =
            typeof body.serverId === 'string' ? body.serverId : '';

          if (serverId !== identity) {
            sendCompanionJson(response, 400, {
              ok: false,
              error: 'Missing serverId.',
            });
            return;
          }

          const previous = companionStates.get(serverId);
          if(sessions.get(serverId)!==session){sharedFrames.clear(serverId);companionFrames.delete(serverId);}
          sessions.set(serverId, session);
          const status: DOALCompanionStatus = {
            serverId,
            connected: true,
            ...parseSnapshot(body),
            serverName: previous?.serverName ?? null,
            pluginVersion:
              typeof body.pluginVersion === 'string'
                ? body.pluginVersion.slice(0, 40)
                : null,
            lastSeen: Date.now(),
            playersOnline:
              typeof body.playersOnline === 'number'
                ? Math.max(0, Math.floor(body.playersOnline))
                : (previous?.playersOnline ?? 0),
          };

          companionStates.set(serverId, status);
          broadcast('companion:status-changed', status);
          sendCompanionJson(response, 200, { ok: true });
          return;
        }

        if (request.method === 'GET' && url.pathname === '/v1/commands') {
          const serverId = url.searchParams.get('serverId') ?? '';

          if (serverId !== identity) throw new Error('Server ID mismatch.');
          const queue = [];
          for (const item of pending.values()) {
            if (item.serverId !== identity || item.session !== session || item.command.expiresAt <= Date.now()) continue;
            if (!item.delivered && !item.canDeliver()) {
              item.finish('Your access changed before the action was sent.');
              continue;
            }
            item.delivered = true;
            queue.push(item.command);
          }
          sendCompanionJson(response, 200, {
            ok: true,
            commands: queue,
          });
          return;
        }

        if (request.method === 'POST' && url.pathname === '/v1/ack') {
          const body = await readCompanionBody(request, 4096);
          const item = typeof body.id === 'string' && pending.get(body.id);
          if (
            item &&
            item.serverId === identity &&
            item.session === session && item.delivered &&
            typeof body.ok === 'boolean'
          )
            item.finish(
              body.ok
                ? undefined
                : 'Plugin rejected the action. Check player and parameters.',
            );
          sendCompanionJson(response, 200, { ok: true });
          return;
        }

        if (request.method === 'POST' && url.pathname === '/v1/events') {
          const body = await readCompanionBody(request);
          const serverId =
            typeof body.serverId === 'string' ? body.serverId : '';
          const type =
            typeof body.type === 'string' ? body.type.slice(0, 60) : '';

          if (serverId !== identity || !type) {
            sendCompanionJson(response, 400, {
              ok: false,
              error: 'Missing serverId or event type.',
            });
            return;
          }

          const event: DOALCompanionEvent | null = companionEvent(serverId, body);
          if (event) broadcast('companion:player-event', event);
          sendCompanionJson(response, 200, { ok: true });
          return;
        }

        if (request.method === 'POST' && url.pathname === '/v1/pov/frame') {
          const body = await readCompanionBody(request, 2 * 1024 * 1024);
          const serverId =
            typeof body.serverId === 'string' ? body.serverId : '';
          const image = typeof body.image === 'string' ? body.image : '';
          if(body.stopped===true && serverId===identity && sessions.get(serverId)===session && nativeVersion(companionStates.get(serverId)?.pluginVersion) && typeof body.playerUuid==='string'){
            sharedFrames.revoke(serverId,body.playerUuid);
            sendCompanionJson(response,200,{ok:true});return;
          }

          if (
            serverId !== identity ||
            !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image) ||
            image.length > 1400000
          ) {
            sendCompanionJson(response, 400, {
              ok: false,
              error: 'Invalid JPEG frame.',
            });
            return;
          }

          if (body.playerUuid !== undefined || body.playerName !== undefined) {
            const state=companionStates.get(serverId);
            if (sessions.get(serverId)!==session || !nativeVersion(state?.pluginVersion) || Date.now()-(state?.lastSeen??0)>=15000 ||
                typeof body.playerUuid!=='string'||typeof body.playerName!=='string'||!state?.players?.some(p=>p.uuid===body.playerUuid&&p.name===body.playerName))
              throw Error('Game-view sender is not an authenticated online player.');
            sharedFrames.put(serverId,body.playerUuid,body.playerName,image);
            sendCompanionJson(response,200,{ok:true});return;
          }
          const now = Date.now();
          const previous = companionFrames.get(serverId);

          if (previous && now - previous.updatedAt < 100) {
            sendCompanionJson(response, 429, {
              ok: false,
              error: 'Frame rate limit exceeded.',
            });
            return;
          }

          companionFrames.set(serverId, {
            serverId,
            dataUrl: image,
            updatedAt: now,
          });

          broadcast('companion:pov-frame', {
            serverId,
            updatedAt: now,
          });

          sendCompanionJson(response, 200, { ok: true });
          return;
        }

        sendCompanionJson(response, 404, {
          ok: false,
          error: 'Endpoint not found.',
        });
      } catch (error) {
        sendCompanionJson(response, 400, {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(companionPort, '127.0.0.1', resolve);
    });

    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Could not determine Companion Bridge port.');
    }

    if (!companionPort) {
      companionPort = address.port;
      try {
        await persistCompanionToken();
      } catch (error) {
        server.close();
        companionPort = 0;
        throw error;
      }
    }
    companionHttpServer = server;
  })();

  try {
    await companionStartPromise;
  } catch (error) {
    companionStartPromise = null;
    throw error;
  }
}

companionHandle('companion:get-config', async () => {
  await startCompanionBridge();

  return {
    ok: true,
    host: '127.0.0.1',
    port: companionPort,
    baseUrl: `http://127.0.0.1:${companionPort}`,
  };
});

companionHandle('companion:get-status', async (_event, serverId: string) => {
  await startCompanionBridge();
  const server = getServer(serverId, await loadServers());
  const installedVersion = await installedCompanion(server);
  const state = companionStates.get(serverId);

  if (!state) {
    return {
      serverId,
      connected: false,
      installedVersion,
      serverName: null,
      pluginVersion: null,
      lastSeen: null,
      playersOnline: 0,
    };
  }

  return {
    ...state,
    installedVersion,
    connected: Date.now() - (state.lastSeen ?? 0) < 15000,
  };
});

companionHandle(
  'companion:send-command',
  async (
    _event,
    serverId: string,
    type: string,
    payload?: Record<string, unknown>,
  ) => {
    if (
      !serverId ||
      serverId.length > 128 ||
      !/^[a-z0-9:_-]{1,60}$/i.test(type)
    ) {
      return { ok: false, error: 'Invalid server or command type.' };
    }

    const state = companionStates.get(serverId);
    const session = sessions.get(serverId);
    if (!state || !session || Date.now() - (state.lastSeen ?? 0) >= 15000)
      return { ok: false, error: 'Companion is offline.' };
    if (!validAction(type, payload) || pending.size >= 100)
      return { ok: false, error: 'Invalid action or queue full.' };
    const principal = captureAccountSession();
    const actor = principal();
    if (!actor) return { ok: false, error: 'Sign in to continue.' };
    if (nativeVersion(state.pluginVersion)&&!nativeActions.includes(type))return {ok:false,error:'This native Companion does not support that action.'};
    if (state.pluginVersion?.includes('fabric') && !inventoryActions.includes(type))
      return { ok: false, error: 'This command requires the Paper or Purpur Companion.' };
    if (inventoryActions.includes(type)) {
      const player = state.players?.find(player => player.uuid === payload?.uuid && player.name === payload?.player);
      if (!player || player.inventoryOmitted || !inventoryMode(player.mode) ||
          (!player.inventoryWritable && state.pluginVersion !== '1.1.0') || (Number(payload?.slot)>=41 && !player.enderWritable))
        return { ok: false, error: 'Inventory editing is unavailable for this player.' };
      try {
        await recordServerAction(actor, serverId, 'Inventory request: ' + type.replace('_', ' '), player.name);
      } catch {
        return { ok: false, error: 'The inventory request could not be recorded. No items were changed.' };
      }
    }
    const id = randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(
        () => finish('No acknowledgment. Check server before repeating.'),
        15000,
      );
      function finish(error?: string) {
        clearTimeout(timer);
        pending.delete(id);
        resolve({ ok: !error, id, error });
      }
      pending.set(id, {
        serverId,
        session,
        finish,
        delivered: false,
        canDeliver: () => {
          const account = principal();
          return !!account && authorizeDesktop(account, 'companion:send-command', [serverId, type, payload]);
        },
        command: {
          id,
          type,
          payload: payload ?? {},
          expiresAt: Date.now() + 15000,
        },
      });
    });
  },
);

companionHandle(
  'companion:get-last-frame',
  async (_event, serverId: string, playerUuid?:string) => {
    if(playerUuid!==undefined){
      if(typeof playerUuid!=='string'||!nativeVersion(companionStates.get(serverId)?.pluginVersion)||!companionStates.get(serverId)?.players?.some(p=>p.uuid===playerUuid)||Date.now()-(companionStates.get(serverId)?.lastSeen??0)>=15000)return null;
      const frame=sharedFrames.get(serverId,playerUuid);
      return frame ? {...frame, remainingMs:Math.max(0,3000-(Date.now()-frame.updatedAt))} : null;
    }
    const frame = companionFrames.get(serverId);
    return frame && Date.now() - frame.updatedAt < 3000 ? frame : null;
  },
);

async function installedCompanion(server: ManagedServer) {
  const fabricJar = path.join(server.path, 'mods', 'DOALCompanion.jar');

  try {
    const info = await fs.lstat(fabricJar);
    if (info.isFile() && !info.isSymbolicLink() && info.size < 8 * 1024 * 1024) {
      const entries=readJarTextEntries(await fs.readFile(fabricJar));
      if(nativeCompanionMetadata(entries.get('META-INF/neoforge.mods.toml')))return '1.0.0 (NeoForge)';
      if(nativeCompanionMetadata(entries.get('META-INF/mods.toml')))return '1.0.0 (Forge)';
      const metadata = entries.get('fabric.mod.json');

      if (metadata) {
        const parsed = JSON.parse(metadata);
        if (parsed.id === 'doal_companion')
          return String(parsed.version ?? 'Unknown') + ' (Fabric)';
      }
    }
  } catch {
    // Continue checking for the Paper Companion.
  }

  const jar = await resolveDOALFilePath(
    server.path,
    'plugins/DOALCompanion.jar',
  );
  try {
    const stat = await fs.stat(jar);
    if (!stat.isFile() || stat.size > 8 * 1024 * 1024) return 'Unknown';
    const meta = readJarTextEntries(await fs.readFile(jar)).get('plugin.yml');
    return meta && parseYamlField(meta, 'name') === 'DOALCompanion'
      ? parseYamlField(meta, 'version')
      : 'Unknown';
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

// Companion installer
companionHandle(
  'companion:install-plugin',
  async (_event, serverId: string) => {
    if (typeof serverId !== 'string' || !serverId.trim()) {
      throw new Error('A valid server ID is required.');
    }

    const servers = await loadServers();
    const server = getServer(serverId, servers);

    if (processes.has(server.id)) {
      throw new Error(
        'Stop this server before installing or updating its companion plugin.',
      );
    }

    if (Date.now() - (companionStates.get(server.id)?.lastSeen ?? 0) < 15000)
      throw new Error('Stop the connected server first.');
    if (launching.has(server.id) || installing.has(server.id)) throw new Error('Installation in progress.');
    installing.add(server.id);
    try {
      const jars = await getDOALInstalledJars(server);
      const selected =
        jars.find((j) => j.active)?.fileName ??
        (jars.length === 1 ? jars[0].fileName : '');
      const native=nativeCompanionTarget(selected);
      if (native || /^(?:server-)?fabric[-.].*\b26\.4\.1\b.*\.jar$/i.test(selected)) {
        await startCompanionBridge();

        const sourceJar = native
          ? (app.isPackaged?path.join(process.resourcesPath,native.file):path.join(app.getAppPath(),'companion-native',native.loader,'build','libs',native.file))
          : app.isPackaged
            ? path.join(process.resourcesPath, 'doal-companion-fabric-live.jar')
            : path.join(app.getAppPath(), 'companion-fabric', 'doal-companion-fabric-live.jar');
        const info=await fs.lstat(sourceJar).catch(()=>null);
        if(!info?.isFile()||info.isSymbolicLink()||info.size>8*1024*1024)throw Error(native?'Build the '+native.loader+' Companion first using the Release 10.2 build instructions.':'Fabric Companion JAR unavailable.');
        const bytes = await fs.readFile(sourceJar);
        const metadata = readJarTextEntries(bytes).get(native?.metadata??'fabric.mod.json');
        if(native?!nativeCompanionMetadata(metadata):(!metadata||JSON.parse(metadata).id!=='doal_companion'))throw Error('Invalid or incompatible Companion JAR.');

        const mods = path.join(server.path, 'mods');
        const config = path.join(server.path, 'config');

        for (const directory of [mods, config]) {
          await fs.mkdir(directory, { recursive: true });
          const info = await fs.lstat(directory);
          if (!info.isDirectory() || info.isSymbolicLink())
            throw new Error('Unsafe Companion directory.');
        }

        const destinationJar = path.join(mods, 'DOALCompanion.jar');
        const configPath = path.join(config, 'doal-companion.properties');

        const escapeProperty = (value: string) =>
          value.replace(/\\/g, '\\\\')
            .replace(/\r/g, '\\r')
            .replace(/\n/g, '\\n')
            .replace(/^ /, '\\ ');

        const properties = [
          `server-id=${escapeProperty(server.id)}`,
          `server-name=${escapeProperty(server.name)}`,
          `base-url=http://127.0.0.1:${companionPort}`,
          `token=${escapeProperty(credential(server.id))}`,
          '',
        ].join('\n');

        const stamp = randomUUID();
        const backups = new Map<string, string>();

        for (const target of [destinationJar, configPath]) {
          const info = await fs.lstat(target).catch((error: NodeJS.ErrnoException) => {
            if (error.code === 'ENOENT') return null;
            throw error;
          });

          if (info) {
            if (!info.isFile() || info.isSymbolicLink())
              throw new Error('Unsafe Companion destination.');

            const backup = `${target}.backup-${stamp}`;
            await fs.copyFile(target, backup, fs.constants.COPYFILE_EXCL);
            backups.set(target, backup);
          }
        }

        const temporaryJar = `${destinationJar}.${stamp}.tmp`;
        const temporaryConfig = `${configPath}.${stamp}.tmp`;
        const replaced: string[] = [];

        try {
          await fs.writeFile(temporaryJar, bytes, { flag: 'wx' });
          await fs.writeFile(temporaryConfig, properties, {
            encoding: 'utf8',
            mode: 0o600,
            flag: 'wx',
          });

          await fs.rename(temporaryJar, destinationJar);
          replaced.push(destinationJar);

          await fs.rename(temporaryConfig, configPath);
          replaced.push(configPath);
        } catch (error) {
          for (const target of replaced.reverse()) {
            const backup = backups.get(target);
            if (backup) await fs.copyFile(backup, target);
            else await fs.rm(target, { force: true });
          }
          throw error;
        } finally {
          await fs.rm(temporaryJar, { force: true }).catch(() => {});
          await fs.rm(temporaryConfig, { force: true }).catch(() => {});
        }

        return {
          ok: true,
          serverId: server.id,
          serverName: server.name,
          pluginPath: destinationJar,
          configPath,
          restartRequired: true,
        };
      }

      if (!/^(?:server-)?(paper|purpur).*\.jar$/i.test(selected))
        throw new Error(
          'Select Paper, Purpur, Fabric 26.4.1, Forge 1.20.1 (47.x), or NeoForge 1.21.1 (21.1.x).',
        );
      const serverInfo = await fs.stat(server.path);
      if (!serverInfo.isDirectory()) {
        throw new Error('The selected server path is not a directory.');
      }

      await startCompanionBridge();

      const sourceJar = app.isPackaged
        ? path.join(process.resourcesPath, 'doal-companion-1.1.0.jar')
        : path.join(
            app.getAppPath(),
            'companion-plugin',
            'build',
            'libs',
            'doal-companion-1.1.0.jar',
          );

      const sourceInfo = await fs.stat(sourceJar).catch(() => null);
      if (!sourceInfo?.isFile() || sourceInfo.size < 1024) {
        throw new Error(
          `Companion plugin JAR was not found or is invalid: ${sourceJar}`,
        );
      }

      const sourceBytes = await fs.readFile(sourceJar);
      const pluginMetadata = readJarTextEntries(sourceBytes).get('plugin.yml');

      if (
        sourceBytes.readUInt32LE(0) !== 0x04034b50 ||
        parseYamlField(pluginMetadata ?? '', 'main') !==
          'com.doal.companion.DOALCompanionPlugin'
      ) {
        throw new Error(
          `Companion plugin JAR was not found or is invalid: ${sourceJar}`,
        );
      }

      const meta =
        readJarTextEntries(await fs.readFile(sourceJar)).get('plugin.yml') ??
        '';
      if (
        parseYamlField(meta, 'name') !== 'DOALCompanion' ||
        parseYamlField(meta, 'version') !== '1.1.0'
      )
        throw new Error('Unexpected Companion JAR metadata.');
      const pluginsRoot = path.join(server.path, 'plugins');
      const pluginDirectory = path.join(pluginsRoot, 'DOALCompanion');

      await fs.mkdir(pluginsRoot, { recursive: true });

      const checkDirectory = async (directory: string) => {
        try {
          const info = await fs.lstat(directory);
          if (info.isSymbolicLink() || !info.isDirectory()) {
            throw new Error(`Unsafe plugin directory: ${directory}`);
          }
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
      };

      await checkDirectory(pluginsRoot);
      await fs.mkdir(pluginDirectory, { recursive: true });
      await checkDirectory(pluginDirectory);

      const destinationJar = path.join(pluginsRoot, 'DOALCompanion.jar');
      const configPath = path.join(pluginDirectory, 'config.yml');
      const stamp = randomUUID();

      let hadJar = false;
      // Preserve existing installation files before replacing them.
      for (const existing of [destinationJar, configPath]) {
        try {
          const info = await fs.lstat(existing);
          if (info.isSymbolicLink() || !info.isFile()) {
            throw new Error(`Refusing to replace an unsafe file: ${existing}`);
          }
          await fs.copyFile(
            existing,
            `${existing}.backup-${stamp}`,
            fs.constants.COPYFILE_EXCL,
          );
          if (existing === destinationJar) hadJar = true;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
      }

      const yaml = [
        '# DOAL Companion configuration',
        `server-id: ${JSON.stringify(server.id)}`,
        `server-name: ${JSON.stringify(server.name)}`,
        '',
        'connection:',
        `  base-url: ${JSON.stringify(`http://127.0.0.1:${companionPort}`)}`,
        `  token: ${JSON.stringify(credential(server.id))}`,
        '',
        'settings:',
        '  heartbeat-seconds: 5',
        '  poll-interval-ticks: 30',
        '',
      ].join('\n');

      const temporaryJar = `${destinationJar}.${randomUUID()}.tmp`;
      const temporaryConfig = `${configPath}.${randomUUID()}.tmp`;

      let replaced = false;
      try {
        await fs.copyFile(sourceJar, temporaryJar);
        await fs.writeFile(temporaryConfig, yaml, {
          encoding: 'utf8',
          mode: 0o600,
        });

        await fs.rename(temporaryJar, destinationJar);

        replaced = true;
        await fs.rename(temporaryConfig, configPath);
      } catch (error) {
        if (replaced && hadJar) {
          await fs.rename(destinationJar + '.backup-' + stamp, destinationJar);
        } else if (replaced) {
          await fs.rename(destinationJar, temporaryJar);
        }
        await fs.rm(temporaryJar, { force: true }).catch(() => {});
        await fs.rm(temporaryConfig, { force: true }).catch(() => {});
        throw error;
      }

      return {
        ok: true,
        serverId: server.id,
        serverName: server.name,
        pluginPath: destinationJar,
        configPath,
        restartRequired: true,
      };
    } finally {
      installing.delete(server.id);
    }
  },
);
// END Companion installer

const primaryInstance = !started && app.requestSingleInstanceLock();
if (!primaryInstance) app.quit();
app.on('second-instance', () => {
  const window = BrowserWindow.getAllWindows()[0];
  if (window) {
    window.show();
    window.focus();
  }
});

const desktop=new Desktop(()=>!!(activeApplicationRequests||processes.size||installing.size||launching.size||clientTransfer||remoteTransfers.active||activeChains.size||fileProgress.size||retries.size))
async function invokeLocal(action:'backups:create'|'servers:command',id:string,arg?:string){
  getServer(id,await loadServers())
  const result=await localActions.get(action)!(undefined as unknown as Electron.IpcMainInvokeEvent,id,arg)
  if(!result?.ok)throw Error(result?.error??'Operation failed.')
}
const relay=new DiscordRelay(path.join(app.getPath('userData'),'discord.json'),
 (id,text)=>invokeLocal('servers:command',id,'say '+text),
 async id=>{
   const server=getServer(id,await loadServers())
   const state=getRuntimeStatus(id)
   const live=companionStates.get(id)
   const online=live&&Date.now()-(live.lastSeen??0)<15000?live.playersOnline:'unknown'
   return server.name+' · '+state.state+' · '+state.uptimeSeconds+' s uptime · Players '+online
 })
const webhooks=new Webhooks(path.join(app.getPath('userData'),'discord-webhooks.json'),value=>{if(!secureAvailable())throw Error('Secure credential storage unavailable.');return safeStorage.encryptString(value).toString('base64');},value=>{if(!secureAvailable())throw Error('Secure credential storage unavailable.');return safeStorage.decryptString(Buffer.from(value,'base64'));});
const activeChains=new Set<string>();
const operations=new Operations(path.join(app.getPath('userData'),'operations-v12.json'),performChain,notify);
function notify(n:Notice){
 broadcast('automation:event',n)
 desktop.record(n)
 relay.enqueue(n)
 webhooks.enqueue(n)
}
function operationEvent(id:string,kind:Trigger){
 // Automated side effects are recorded but never recursively trigger another chain.
 const work=activeChains.has(id)?(['crashed','started','stopped','backup-complete'].includes(kind)?operations.record(id,kind,kind.replaceAll('-',' ')):Promise.resolve()):operations.event(id,kind);
 void work.catch(()=>console.error('Could not persist operations event.'));
}
function recoveryNotice(id:string,title:string,message:string){
 notify({serverId:id,category:'recovery',message:title+' · '+message});
 void operations.record(id,'recovery',title,message).catch(()=>console.error('Could not persist recovery history.'));
}
async function performStep(id:string,task:Step):Promise<string>{
 const server=getServer(id,await loadServers());
 switch(task.action){
   case 'start':
   case 'restart':
    if(task.action==='restart'&&!processes.has(id))throw Error('Server is offline.');
    await withLaunchLock(id,()=>startServer(server,{},null,task.action==='restart',undefined,true));
    return 'Process started';
   case 'stop':
    await stopServer(id);
    return 'Stopped';
   case 'retention': {
    if(processes.has(id)||installing.has(id)||launching.has(id))throw Error('Stop the server before backup retention.');
    installing.add(id);try{const r=await retainServerBackups(id,Number(task.argument));return 'Archived '+r.archived+' older backups';}finally{installing.delete(id)}
   }
   case 'backup':
    await invokeLocal('backups:create',id);
    notify({serverId:id,category:'backups',message:'Automated backup completed.'});
    operationEvent(id,'backup-complete');
    return 'Backup created';
   case 'command':
   case 'announce':
    await invokeLocal('servers:command',id,(task.action==='announce'?'say ':'')+task.argument);
    return 'Sent to console';
   case 'notify':
    notify({serverId:id,category:'automation',message:task.argument});
    return 'Notification sent';
 }
}
async function performChain(id:string,condition:Condition,steps:Step[]):Promise<string>{
 if(desktop.installingUpdate)throw Error('DOAL is installing an update.');
 if(activeChains.has(id))throw Error('Another automation chain is running.');
 activeChains.add(id);
 try{
  if(closing)throw Error('DOAL is closing.');
  getServer(id,await loadServers());
  const state=getRuntimeStatus(id).state,live=companionStates.get(id);
  if(condition==='running'&&state!=='running')return 'Skipped: server not running';
  if(condition==='stopped'&&state!=='stopped')return 'Skipped: server not stopped';
  if(condition==='empty'&&(state!=='running'||!live?.connected||Date.now()-(live.lastSeen??0)>=15000||live.playersOnline!==0))return 'Skipped: no confirmed empty running server';
  const results:string[]=[];
  for(const step of steps){if(closing)throw Error('DOAL is closing.');try{results.push(await performStep(id,validateStep(step)));}catch(e){throw Error('Step '+(results.length+1)+' ('+step.action+') failed. '+(e instanceof Error?e.message:'Operation failed.'));}}
  return results.join(' · ');
 }finally{activeChains.delete(id);}
}
const scheduler=new Scheduler(path.join(app.getPath('userData'),'schedules.json'),async task=>{
 let result:string;
 try{result=await performChain(task.serverId,task.condition??'always',task.steps??[{action:task.action,argument:task.argument}]);}
 catch(e){await operations.record(task.serverId,'schedule','Scheduled task','Task failed. Review the scheduler result.','failed').catch(()=>{});throw e;}
 await operations.record(task.serverId,'schedule','Scheduled task',result,result.startsWith('Skipped')?'skipped':'completed').catch(()=>{});
 return result;
},notify)
ipcMain.handle('operations:read',async(_,id:string)=>{
 getServer(id,await loadServers());return operations.view(id,currentAccount()?.role!=='owner');
});
ipcMain.handle('operations:manage',async(_,id:string,change:OperationsChange)=>{
 getServer(id,await loadServers());const actor=currentAccount();if(actor?.role!=='owner')throw Error('Owner required.');
 const result=await operations.change(id,change);await recordServerAction(actor,id,'Automation '+change.op).catch(()=>{});return result;
});
ipcMain.handle('webhook:manage',async(_,id:string,change?:WebhookChange)=>{
 getServer(id,await loadServers());if(!change)return webhooks.state(id);const actor=currentAccount();if(actor?.role!=='owner')throw Error('Owner required.');
 const result=await webhooks.change(id,change);await recordServerAction(actor,id,'Discord webhook '+change.op).catch(()=>{});return result;
});
ipcMain.handle('jobs:manage',async(_,id:string,change?:Change)=>{
 getServer(id,await loadServers())
 if(!change)return scheduler.list(id);const actor=currentAccount();const result=await scheduler.change(id,change);if(actor)await recordServerAction(actor,id,'Schedule '+change.op).catch(()=>{});return result;
})
ipcMain.handle('discord:manage',async(_,id:string,action:string,c:Relay,token:string)=>{
 getServer(id,await loadServers())
 if(action==='save'||action==='disconnect'){const result=await relay.save(id,action==='save'?c:null,action==='save'?token:'');const actor=currentAccount();if(actor)await recordServerAction(actor,id,'Discord bot '+action).catch(()=>{});return result;}
 if(action==='status')await relay.postStatus(id)
 return relay.state(id)
})
ipcMain.handle('desktop:settings',(e,action,settings)=>desktop.action(BrowserWindow.fromWebContents(e.sender)!,action,settings))
const createWindow = () => {
  const mainWindow = new BrowserWindow({
    autoHideMenuBar: true,
    backgroundColor: '#151618',
    width: 1200,
    height: 800,
    minWidth: 850,
    minHeight: 600,
    ...(process.platform==='win32'?{icon:path.join(app.isPackaged?process.resourcesPath:path.join(app.getAppPath(),'assets'),'doal.ico')}:{}) ,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.removeMenu();
  mainWindow.setMenuBarVisibility(false);

  const entry = path.join(__dirname, '../renderer', MAIN_WINDOW_VITE_NAME, 'index.html');
  let startupRetry = 0;
  let startupTimer: ReturnType<typeof setTimeout> | undefined;
  authorizedWindows.set(mainWindow.webContents, MAIN_WINDOW_VITE_DEV_SERVER_URL
    ? new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL).href : pathToFileURL(entry).href);
  desktop.attach(mainWindow)
  const showLoadFailure = (error: unknown) => {
    if (mainWindow.isDestroyed()) return;
    // A reload or navigation can cancel a pending load while the replacement page is healthy.
    if ((error as { code?: string })?.code === 'ERR_ABORTED') return;
    console.error('DOAL renderer failed to load:', error);
    authorizedWindows.delete(mainWindow.webContents);
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>DOAL startup error</title><body style="margin:0;padding:32px;background:#151618;color:#eee;font:15px system-ui"><h1>DOAL could not load</h1><p>The application interface failed to load. Restart DOAL and check the startup output for details.</p></body></html>`;
    void mainWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).catch(recoveryError => {
      console.error('DOAL recovery page failed to load:', recoveryError);
    });
  };
  mainWindow.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.error('DOAL preload failed:', preloadPath, error);
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => showLoadFailure(details.reason));
  mainWindow.webContents.on('did-finish-load', () => {
    if (!MAIN_WINDOW_VITE_DEV_SERVER_URL) return;
    if (startupTimer) clearTimeout(startupTimer);
    startupTimer = setTimeout(() => {
      if (mainWindow.isDestroyed() || mainWindow.webContents.getURL() !== new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL).href) return;
      void mainWindow.webContents.executeJavaScript("!!document.querySelector('#root > [role=status]')", true).then(stillStarting => {
        if (!stillStarting || mainWindow.isDestroyed()) return;
        if (startupRetry++ < 2) void mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL).catch(showLoadFailure);
        else showLoadFailure(new Error('The renderer did not initialize after two retries.'));
      }).catch(showLoadFailure);
    }, 8000);
  });
  mainWindow.on('closed', () => { if (startupTimer) clearTimeout(startupTimer); });
  mainWindow.webContents.on('will-attach-webview',event=>event.preventDefault())
  mainWindow.webContents.session.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false))
  mainWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  mainWindow.webContents.on('will-navigate', event => event.preventDefault());
  mainWindow.webContents.on('will-redirect', event => event.preventDefault());
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL).catch(showLoadFailure);
  } else {
    void mainWindow.loadFile(entry).catch(showLoadFailure);
  }

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.webContents.openDevTools();
  }
};

app.whenReady().then(async() => {
  // Remove the menu itself so Alt cannot reveal it.
  Menu.setApplicationMenu(null);
  if (!primaryInstance) return;
  if(process.platform==='win32')app.setAppUserModelId('com.squirrel.doal.doal');
  const initialized=await Promise.allSettled([desktop.init(),scheduler.init(),relay.init(),initConnectivity(),operations.init(),webhooks.init()])
  scheduler.start()
  initialized.forEach((result,index)=>{if(result.status==='rejected')console.error(['Desktop','Schedules','Discord','Remote connectivity','Operations','Discord webhooks'][index]+' settings unavailable. Existing files preserved.')})
  registerMonitor(ipcMain, loadServers, id => processes.get(id)?.child.pid, id => {
    const live = companionStates.get(id);
    const fresh = live?.connected && Date.now() - (live.lastSeen ?? 0) < 15000;
    return {players: fresh ? live.playersOnline ?? null : null, tps: fresh ? live.tps ?? null : null, mspt: fresh ? live.mspt ?? null : null};
  },{state:id=>getRuntimeStatus(id).state,companion:id=>{const live=companionStates.get(id);return live?.connected&&Date.now()-(live.lastSeen??0)<15000?1:0;},observe:async rows=>{void operations.observe(rows).catch(()=>console.error('Could not persist operations samples.'));}});
  void startCompanionBridge().catch((error: unknown) => console.error('DOAL Companion Bridge failed:', error));
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  closing=true; scheduler.close();relay.close();operations.close();webhooks.close();
  clearInterval(transferSweeper);if(hostRetry)clearInterval(hostRetry);clientTransfer?.abort();remoteHost.suspend();remoteClient.suspend(); // Preserve saved remote sign-ins and host identity on normal application exit.
  for(const retry of retries.values())retry.abort();
  for (const [serverId, running] of processes) {
    sendConsole(
      serverId,
      'system',
      'DOAL is closing. Requesting server shutdown...',
    );
    try {
      if (running.child.stdin.writable) running.child.stdin.write('stop\n');
    } catch {
      // Ignore processes that are already closing.
    }
  }

  for (const item of pending.values()) item.finish("Bridge closing.");
  companionHttpServer?.close();
  companionHttpServer?.closeAllConnections();
  companionHttpServer = null;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
