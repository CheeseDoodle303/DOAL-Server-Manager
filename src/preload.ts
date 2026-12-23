import { contextBridge, ipcRenderer } from 'electron';

type LaunchConfig = {
  retryLimit?:number;
  retryDelay?:number;
  jvmArgs?: string;
  minMemoryGb?: number;
  maxMemoryGb?: number;
};

contextBridge.exposeInMainWorld('doal', {
  remoteHost:(action:string,data?:unknown)=>ipcRenderer.invoke('remote:host',action,data),
  remoteClient:(action:string,data?:unknown)=>ipcRenderer.invoke('remote:client',action,data),
  accountAction: (action: string, data?: unknown) => ipcRenderer.invoke('accounts:action', action, data),
  monitor:(id?:string,history=true)=>ipcRenderer.invoke('monitor:read',id,history),
  monitorAction:(action:string)=>ipcRenderer.invoke('monitor:action',action),
  desktop:(action:string,settings?:unknown)=>ipcRenderer.invoke('desktop:settings',action,settings),
  operations:(id:string,change?:unknown)=>change===undefined?ipcRenderer.invoke('operations:read',id):ipcRenderer.invoke('operations:manage',id,change),
  webhook:(id:string,change?:unknown)=>ipcRenderer.invoke('webhook:manage',id,change),
  jobs:(id:string,change?:unknown)=>ipcRenderer.invoke('jobs:manage',id,change),
  relay:(id:string,action:string,config?:unknown,token?:string)=>ipcRenderer.invoke('discord:manage',id,action,config,token),
  automationEvents:(callback:(notice:unknown)=>void)=>{
    const listener=(_event:Electron.IpcRendererEvent,notice:unknown)=>callback(notice);
    ipcRenderer.on('automation:event',listener);
    return ()=>ipcRenderer.removeListener('automation:event',listener);
  },
  getSystemStats: () => ipcRenderer.invoke('system:stats'),
  getServers: () => ipcRenderer.invoke('servers:get'),
  renameServer: (serverId: string, newName: string) =>
    ipcRenderer.invoke('servers:rename', serverId, newName),
  removeServer: (serverId: string) =>
    ipcRenderer.invoke('servers:remove', serverId),
  reconnectServer: (serverId: string) =>
    ipcRenderer.invoke('servers:reconnect', serverId),
  addExistingServer: (create=false, name?: string) => ipcRenderer.invoke('servers:add-existing',create,name),
  detectServer: (serverId: string) =>
    ipcRenderer.invoke('servers:detect', serverId),
  getServerProperties: (serverId: string) =>
    ipcRenderer.invoke('servers:properties', serverId),
  saveServerProperties: (serverId: string, values: Record<string, string>) =>
    ipcRenderer.invoke('servers:properties:save', serverId, values),
  getServerCrashLogs: (serverId: string) =>
    ipcRenderer.invoke('servers:crash-logs', serverId),
  readServerDiagnosticLog: (serverId: string, relativePath: string) =>
    ipcRenderer.invoke('servers:read-diagnostic-log', serverId, relativePath),
  getServerProcessDetails: (serverId: string) =>
    ipcRenderer.invoke('servers:process-details', serverId),
  getJavaDiagnostics: (id?:string) => ipcRenderer.invoke('servers:java-diagnostics',id),
  getLaunchSettings:(id:string)=>ipcRenderer.invoke('servers:launch-settings',id),
  saveLaunchSettings:(id:string,input:LaunchConfig)=>ipcRenderer.invoke('servers:save-launch',id,input),
  chooseJava:(id:string,reset:boolean)=>ipcRenderer.invoke('servers:choose-java',id,reset),
  forceStop:(id:string)=>ipcRenderer.invoke('servers:force-stop',id),
  getInstalledServerJars: (serverId: string) =>
    ipcRenderer.invoke('servers:jars', serverId),
  setActiveServerJar: (serverId: string, fileName: string) =>
    ipcRenderer.invoke('servers:set-active-jar', serverId, fileName),

  startServer: (serverId: string, config?: LaunchConfig) =>
    ipcRenderer.invoke('servers:start', serverId, config),
  stopServer: (serverId: string) =>
    ipcRenderer.invoke('servers:stop', serverId),
  restartServer: (serverId: string, config?: LaunchConfig) =>
    ipcRenderer.invoke('servers:restart', serverId, config),
  getConsoleCommandData: (serverId: string) =>
    ipcRenderer.invoke('console:get-data', serverId),
  recordConsoleCommand: (serverId: string, command: string) =>
    ipcRenderer.invoke('console:record-command', serverId, command),
  clearConsoleHistory: (serverId: string) =>
    ipcRenderer.invoke('console:clear-history', serverId),
  saveConsoleCommand: (
    serverId: string,
    input: { name: string; command: string; description?: string },
  ) => ipcRenderer.invoke('console:save-command', serverId, input),
  deleteConsoleCommand: (serverId: string, commandId: string) =>
    ipcRenderer.invoke('console:delete-command', serverId, commandId),
  setConsoleAlias: (serverId: string, alias: string, command: string) =>
    ipcRenderer.invoke('console:set-alias', serverId, alias, command),
  deleteConsoleAlias: (serverId: string, alias: string) =>
    ipcRenderer.invoke('console:delete-alias', serverId, alias),
  sendServerCommand: (serverId: string, command: string) =>
    ipcRenderer.invoke('servers:command', serverId, command),
  getServerStatus: (serverId: string) =>
    ipcRenderer.invoke('servers:status', serverId),
  getServerStatuses: () => ipcRenderer.invoke('servers:statuses'),
  searchServerFiles:(id:string,query:string)=>ipcRenderer.invoke('files:search',id,query),
  duplicateWorld:(id:string,source:string,target:string)=>ipcRenderer.invoke('worlds:duplicate',id,source,target),
  renameWorld:(id:string,source:string,target:string)=>ipcRenderer.invoke('worlds:rename',id,source,target),
  retainBackups:(id:string,keep:number)=>ipcRenderer.invoke('backups:retain',id,keep),
  getWorldDetails: (serverId: string) =>
    ipcRenderer.invoke('worlds:details', serverId),
  importWorld: (serverId: string, name?: string) =>
    ipcRenderer.invoke('worlds:import', serverId, name),
  exportWorld: (serverId: string, worldName: string) =>
    ipcRenderer.invoke('worlds:export', serverId, worldName),
  deleteWorld: (serverId: string, worldName: string) =>
    ipcRenderer.invoke('worlds:delete', serverId, worldName),

  worldsList: (serverId: string) => ipcRenderer.invoke('worlds:list', serverId),
  switchWorld: (serverId: string, worldName: string) =>
    ipcRenderer.invoke('worlds:switch', serverId, worldName),

  getBackups: (serverId: string) =>
    ipcRenderer.invoke('backups:list', serverId),
  exportBackup:(id:string,name:string)=>ipcRenderer.invoke('backups:export',id,name),
  verifyBackup:(id:string,name:string)=>ipcRenderer.invoke('backups:verify',id,name),
  createBackup: (serverId: string, options?: { name?: string; description?: string;world?:string }) =>
    ipcRenderer.invoke('backups:create', serverId, options),
  restoreBackup: (serverId: string, backupName: string) =>
    ipcRenderer.invoke('backups:restore', serverId, backupName),
  deleteBackup: (serverId: string, backupName: string) =>
    ipcRenderer.invoke('backups:delete', serverId, backupName),

  getPlayers: (serverId: string) => ipcRenderer.invoke('players:get', serverId),
  searchPlayers: (serverId: string, query?: string) =>
    ipcRenderer.invoke('players:search', serverId, query ?? ''),
  getPlayerActivity: (
    serverId: string,
    options?: { query?: string; limit?: number; offset?: number },
  ) => ipcRenderer.invoke('players:activity', serverId, options ?? {}),
  getPlayerDirectory: (id: string) => ipcRenderer.invoke('players:directory', id),
    getPlayerAnalytics: (serverId: string) =>
    ipcRenderer.invoke('players:analytics', serverId),  getPlayerAccessLists: (serverId: string) =>
    ipcRenderer.invoke('players:access-lists', serverId),
  updatePlayerAccess: (
    serverId: string,
    playerName: string,
    action: string,
  ) =>
    ipcRenderer.invoke(
      'players:access-update',
      serverId,
      playerName,
      action,
    ),  getPlayerBanList: (serverId: string) =>
    ipcRenderer.invoke('players:ban-list', serverId),
  temporarilyBanPlayer: (
    serverId: string,
    playerName: string,
    durationMinutes: number,
    reason?: string,
  ) =>
    ipcRenderer.invoke(
      'players:temp-ban',
      serverId,
      playerName,
      durationMinutes,
      reason ?? '',
    ),  getPlayerDetails: (serverId: string, playerName: string) =>
    ipcRenderer.invoke('players:details', serverId, playerName),  getPlayerModerationHistory: (serverId: string) =>
    ipcRenderer.invoke('players:moderation-history', serverId),
  moderatePlayer: (
    serverId: string,
    playerName: string,
    action: string,
    reason?: string,
  ) =>
    ipcRenderer.invoke(
      'players:moderate',
      serverId,
      playerName,
      action,
      reason ?? '',
    ),  getPlayerHistory: (serverId: string) =>
    ipcRenderer.invoke('players:history', serverId),
  savePlayerNotes: (serverId: string, playerKey: string, notes: string) =>
    ipcRenderer.invoke('players:notes', serverId, playerKey, notes),
  updatePlayerList: (
    serverId: string,
    listName: string,
    action: string,
    playerName: string,
  ) =>
    ipcRenderer.invoke(
      'players:update',
      serverId,
      listName,
      action,
      playerName,
    ),
  healOfflinePlayer:(id:string,name:string)=>ipcRenderer.invoke('players:offline-heal',id,name),
  teleportLastDeath:(id:string,name:string)=>ipcRenderer.invoke('players:last-death-teleport',id,name),
  fileProgress:(id:string)=>ipcRenderer.invoke('files:progress',id),
  fileArchive:(id:string,mode:string,source:string,target:string)=>ipcRenderer.invoke('files:archive',id,mode,source,target),
  backupArchiveLocation:(id:string)=>ipcRenderer.invoke('backups:archive-location',id),
  backupArchiveSettings:(id:string,mode:string)=>ipcRenderer.invoke('backups:archive-settings',id,mode),
  importBackupArchive:(id:string)=>ipcRenderer.invoke('backups:import-archive',id),
  configureWorldSeed:(id:string,world:string,seed:string)=>ipcRenderer.invoke('worlds:seed-config',id,world,seed),
  transferItem:(id:string,mode:string,source:string,target:string)=>ipcRenderer.invoke('files:transfer',id,mode,source,target),
  browseServerFolder: (serverId: string, relativePath?: string) =>
    ipcRenderer.invoke('files:browse', serverId, relativePath),
  readServerTextFile: (serverId: string, relativePath: string) =>
    ipcRenderer.invoke('files:read-text', serverId, relativePath),
  writeServerTextFile: (serverId: string, relativePath: string, content: string,expected?:string) =>
    ipcRenderer.invoke('files:write-text', serverId, relativePath, content,expected),
  createServerFileItem: (serverId: string, relativePath: string, kind: 'file' | 'directory') =>
    ipcRenderer.invoke('files:create', serverId, relativePath, kind),
  renameServerFileItem: (serverId: string, relativePath: string, newName: string) =>
    ipcRenderer.invoke('files:rename', serverId, relativePath, newName),
  deleteServerFileItem: (serverId: string, relativePath: string) =>
    ipcRenderer.invoke('files:delete', serverId, relativePath),
  getSoftwareVersions: (software: 'vanilla' | 'paper' | 'purpur' | 'fabric' | 'forge' | 'neoforge') =>
    ipcRenderer.invoke('software:versions', software),
  installServerSoftware: (
    serverId: string,
    software: 'vanilla' | 'paper' | 'purpur' | 'fabric' | 'forge' | 'neoforge',
    version: string, activate?:boolean,
  ) => ipcRenderer.invoke('software:install', serverId, software, version, activate),
  softwareRecovery:(id:string)=>ipcRenderer.invoke('software:recovery',id),
  softwareRollback:(id:string)=>ipcRenderer.invoke('software:rollback',id),
  repositoryUpdates: (id:string)=>ipcRenderer.invoke('repository:updates',id),
  repositoryUpdate: (id:string,names:string[])=>ipcRenderer.invoke('repository:update',id,names),
  repositorySearch: (id:string,query:string)=>ipcRenderer.invoke('repository:search',id,query),
  repositoryVersions: (id:string,project:string)=>ipcRenderer.invoke('repository:versions',id,project),
  repositoryInstall: (id:string,project:string,version:string)=>ipcRenderer.invoke('repository:install',id,project,version),
  scanServerEcosystem: (serverId: string) =>
    ipcRenderer.invoke('ecosystem:scan', serverId),

  getServerFiles: (serverId: string) =>
    ipcRenderer.invoke('files:list', serverId),
  addServerFiles: (serverId: string, folder: string) =>
    ipcRenderer.invoke('files:add', serverId, folder),
  removeServerFile: (serverId: string, folder: string, fileName: string) =>
    ipcRenderer.invoke('files:remove', serverId, folder, fileName),

  installCompanionPlugin: (serverId: string) =>
    ipcRenderer.invoke('companion:install-plugin', serverId),
  getCompanionConfig: () => ipcRenderer.invoke('companion:get-config'),
  getCompanionStatus: (serverId: string) =>
    ipcRenderer.invoke('companion:get-status', serverId),
  sendCompanionCommand: (
    serverId: string,
    type: string,
    payload?: Record<string, unknown>,
  ) => ipcRenderer.invoke('companion:send-command', serverId, type, payload),
  getLastPOVFrame: (serverId: string, playerUuid?:string) =>
    ipcRenderer.invoke('companion:get-last-frame', serverId, playerUuid),
  onCompanionStatusChanged: (callback: (data: DOALCompanionStatus) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      data: DOALCompanionStatus,
    ) => callback(data);
    ipcRenderer.on('companion:status-changed', listener);
    return () => ipcRenderer.removeListener('companion:status-changed', listener);
  },
  onCompanionPlayerEvent: (callback: (data: DOALCompanionEvent) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      data: DOALCompanionEvent,
    ) => callback(data);
    ipcRenderer.on('companion:player-event', listener);
    return () => ipcRenderer.removeListener('companion:player-event', listener);
  },
  onPOVFrame: (
    callback: (data: { serverId: string; updatedAt: number }) => void,
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      data: { serverId: string; updatedAt: number },
    ) => callback(data);
    ipcRenderer.on('companion:pov-frame', listener);
    return () => ipcRenderer.removeListener('companion:pov-frame', listener);
  },  onServerOutput: (callback: (data: ServerConsoleEvent) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      data: ServerConsoleEvent | {lines:ServerConsoleEvent[]},
    ) => {
      if ('lines' in data) data.lines.forEach(callback);
      else callback(data);
    };
    ipcRenderer.on('servers:console-output', listener);
    return () => ipcRenderer.removeListener('servers:console-output', listener);
  },

  onServerStatusChanged: (callback: (data: ServerRuntimeStatus) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      data: ServerRuntimeStatus,
    ) => callback(data);
    ipcRenderer.on('servers:status-changed', listener);
    return () => ipcRenderer.removeListener('servers:status-changed', listener);
  },
});
