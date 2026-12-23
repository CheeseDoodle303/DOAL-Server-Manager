/// <reference types="@electron-forge/plugin-vite/forge-vite-env" />

declare module '*.css';

type ManagedServer = {
  id: string;
  name: string;
  path: string;
};

type AddServerResult = { server: ManagedServer } | { error: string } | null;
type ServerManagementResult = {
  ok: boolean;
  error?: string;
  server?: ManagedServer;
  cancelled?: boolean;
  message?: string;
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

type ServerProperties = {
  exists: boolean;
  values: Record<string, string>;
};

type LaunchConfig = {
  retryLimit?:number;
  retryDelay?:number;
  jvmArgs?: string;
  minMemoryGb?: number;
  maxMemoryGb?: number;
};

type ServerRuntimeStatus = {
  onlineNames?: string[];
  serverId: string;
  state: 'stopped' | 'starting' | 'running' | 'error';
  uptimeSeconds: number;
  exitCode: number | null;
  error: string | null;
};

type ServerConsoleEvent = {
  serverId: string;
  stream: 'stdout' | 'stderr' | 'system';
  text: string;
  timestamp: number;
};

type ServerActionResult = {
  ok: boolean;
  error?: string;
  alreadyStopped?: boolean;
};

type WorldInfo = {
  name: string;
  active: boolean;
};

type BackupInfo = {
 displayName?:string;world?:string;
  name: string;
  createdAt: number;
  description?: string;
  totalBytes?: number;
  fileCount?: number;
  compressedBytes?:number;
};

type PlayerSession = {
  joinedAt: number;
  leftAt: number | null;
  durationMs: number;
};

type PlayerProfile = {
  uuid: string | null;
  name: string;
  firstSeen: number;
  lastSeen: number;
  totalPlaytimeMs: number;
  notes: string;
  sessions: PlayerSession[];
};
type PlayerLists = {
  whitelist: Array<Record<string, unknown>>;
  operators: Array<Record<string, unknown>>;
  bannedPlayers: Array<Record<string, unknown>>;
};

type ServerFiles = {
  mods: string[];
  plugins: string[];
};
type SystemStats = {
  cpuPercent: number;
  memoryTotal: number;
  memoryFree: number;
  memoryUsed: number;
};

type DOALCompanionStatus = import("./companion").LiveStatus & {installedVersion?:string|null};

type DOALCompanionEvent = {
  serverId: string;
  type: string;
  playerName?: string;
  playerUuid?: string;
  message?: string;
  timestamp: number;
  [key: string]: unknown;
};

type DOALCompanionConfig = {
  ok: boolean;
  host: string;
  port: number;
  baseUrl: string;
};

type DOALCompanionInstallResult = {
  ok: boolean;
  serverId: string;
  serverName: string;
  pluginPath: string;
  configPath: string;
  restartRequired: boolean;
};


interface Window {
  doal: {
    remoteHost:(action:string,data?:unknown)=>Promise<import('./remoteTypes').HostState>;
    remoteClient:(action:string,data?:unknown)=>Promise<unknown>;
    accountAction: (action: string, data?: unknown) => Promise<unknown>;
    monitor:(id?:string,history?:boolean)=>Promise<import('./monitor').Monitor>;
    monitorAction:(action:string)=>Promise<string>;
    desktop:(action:'get'|'save'|'folder'|'logs'|'check'|'apply'|'report'|'access',settings?:import('./desktop').Preferences|string)=>Promise<import('./desktop').DesktopState>;
    operations:(id:string,change?:import('./operations').Change)=>Promise<import('./operations').View>;
    webhook:(id:string,change?:import('./webhook').WebhookChange)=>Promise<import('./webhook').WebhookState>;
    jobs:(id:string,change?:import('./scheduler').Change)=>Promise<import('./scheduler').Job[]>;
    relay:(id:string,action:'get'|'save'|'disconnect'|'status',config?:import('./discord').Relay,token?:string)=>Promise<import('./discord').RelayState>;
    automationEvents:(callback:(notice:import('./scheduler').Notice)=>void)=>()=>void;
    getSystemStats: () => Promise<SystemStats>;
    getServers: () => Promise<ManagedServer[]>;
    renameServer: (serverId: string, newName: string) => Promise<ServerManagementResult>;
    removeServer: (serverId: string) => Promise<ServerManagementResult>;
    reconnectServer: (serverId: string) => Promise<ServerManagementResult>;
    addExistingServer: (create?:boolean, name?: string) => Promise<AddServerResult>;
    detectServer: (serverId: string) => Promise<ServerDetection>;
    getServerProperties: (serverId: string) => Promise<ServerProperties>;
    saveServerProperties: (
      serverId: string,
      values: Record<string, string>,
    ) => Promise<ServerActionResult>;
    getServerCrashLogs: (serverId: string) => Promise<{
      ok: boolean;
      logs: {
        fileName: string;
        relativePath: string;
        modifiedAt: number;
        sizeBytes: number;
        content: string;
      }[];
      error?: string;
    }>;
    readServerDiagnosticLog: (
      serverId: string,
      relativePath: string,
    ) => Promise<{
      ok: boolean;
      fileName?: string;
      content?: string;
      truncated?: boolean;
      error?: string;
    }>;
    getServerProcessDetails: (serverId: string) => Promise<{
      ok: boolean;
      serverId?: string;
      running?: boolean;
      pid?: number | null;
      status?: ServerRuntimeStatus;
      serverPath?: string;
      checkedAt?: number;
      error?: string;
    }>;
    getLaunchSettings:(id:string)=>Promise<import('./launch').LaunchOptions>;
    saveLaunchSettings:(id:string,input:LaunchConfig)=>Promise<import('./launch').LaunchOptions>;
    chooseJava:(id:string,reset:boolean)=>Promise<import('./launch').LaunchOptions>;
    forceStop:(id:string)=>Promise<ServerActionResult>;
    getJavaDiagnostics: (id?:string) => Promise<{
      installed: boolean;
      version: string | null;
      majorVersion: number | null;
      output: string;
      error: string | null;
    }>;
    getInstalledServerJars: (serverId: string) => Promise<{
      ok: boolean;
      jars: {
        fileName: string;
        sizeBytes: number;
        modifiedAt: number;
        active: boolean;
      }[];
      error?: string;
    }>;
    setActiveServerJar: (serverId: string, fileName: string) => Promise<{
      ok: boolean;
      fileName?: string;
      error?: string;
    }>;

    startServer: (
      serverId: string,
      config?: LaunchConfig,
    ) => Promise<ServerActionResult>;
    stopServer: (serverId: string) => Promise<ServerActionResult>;
    restartServer: (
      serverId: string,
      config?: LaunchConfig,
    ) => Promise<ServerActionResult>;
    getConsoleCommandData: (serverId: string) => Promise<{
      history: string[];
      saved: {
        id: string;
        name: string;
        command: string;
        description: string;
        createdAt: number;
      }[];
      aliases: Record<string, string>;
    }>;
    recordConsoleCommand: (serverId: string, command: string) => Promise<{ ok: boolean }>;
    clearConsoleHistory: (serverId: string) => Promise<{ ok: boolean }>;
    saveConsoleCommand: (
      serverId: string,
      input: { name: string; command: string; description?: string },
    ) => Promise<{
      ok: boolean;
      saved?: {
        id: string;
        name: string;
        command: string;
        description: string;
        createdAt: number;
      };
    }>;
    deleteConsoleCommand: (serverId: string, commandId: string) => Promise<{ ok: boolean }>;
    setConsoleAlias: (serverId: string, alias: string, command: string) => Promise<{ ok: boolean }>;
    deleteConsoleAlias: (serverId: string, alias: string) => Promise<{ ok: boolean }>;
    sendServerCommand: (
      serverId: string,
      command: string,
    ) => Promise<ServerActionResult>;
    getServerStatus: (serverId: string) => Promise<ServerRuntimeStatus>;
    getServerStatuses: () => Promise<ServerRuntimeStatus[]>;
    searchServerFiles:(id:string,query:string)=>Promise<{ok:boolean;error?:string;truncated?:boolean;entries:{name:string;path:string;type:'file'|'directory';size:number;modifiedAt:number}[]}>;
    duplicateWorld:(id:string,source:string,target:string)=>Promise<ServerActionResult>;
    renameWorld:(id:string,source:string,target:string)=>Promise<ServerActionResult>;
    retainBackups:(id:string,keep:number)=>Promise<ServerActionResult & {archived?:number}>;
    getWorldDetails: (serverId: string) => Promise<{
      ok: boolean;
      error?: string;
      worlds: {
        name: string;
        active: boolean;
        sizeBytes: number;
        path: string;
        modifiedAt?: number;
        metadata?: {seed?:string;levelName?:string;version?:string;dataVersion?:number;lastPlayed?:number;gameType?:number;hardcore:boolean};
        hasNether: boolean;
        hasEnd: boolean;
      }[];
    }>;
    importWorld: (serverId: string, name?: string) => Promise<{
      ok: boolean;
      name?: string;
      cancelled?: boolean;
      error?: string;
    }>;
    exportWorld: (serverId: string, worldName: string) => Promise<{
      ok: boolean;
      name?: string;
      destination?: string;
      sizeBytes?: number;
      cancelled?: boolean;
      error?: string;
    }>;
    deleteWorld: (serverId: string, worldName: string) => Promise<{
      ok: boolean;
      name?: string;
      error?: string;
    }>;
    worldsList: (
      serverId: string,
    ) => Promise<{ worlds: WorldInfo[]; activeWorld: string }>;
    switchWorld: (
      serverId: string,
      worldName: string,
    ) => Promise<ServerActionResult>;

    getBackups: (serverId: string) => Promise<BackupInfo[]>;
    exportBackup:(id:string,name:string)=>Promise<ServerActionResult & {cancelled?:boolean}>;
    verifyBackup:(id:string,name:string)=>Promise<ServerActionResult>;
    createBackup: (
      serverId: string,
      options?: { name?: string; description?: string;world?:string },
    ) => Promise<
      ServerActionResult & {
        name?: string;
        description?: string;
        totalBytes?: number;
        fileCount?: number;
        compressed?: string;
        warning?: string;
      }
    >;
    restoreBackup: (
      serverId: string,
      backupName: string,
    ) => Promise<ServerActionResult>;
    deleteBackup: (
      serverId: string,
      backupName: string,
    ) => Promise<ServerActionResult>;

    getPlayers: (serverId: string) => Promise<PlayerLists>;
    searchPlayers: (
      serverId: string,
      query?: string,
    ) => Promise<{ ok: boolean; players: PlayerProfile[]; total: number }>;
    getPlayerActivity: (
      serverId: string,
      options?: { query?: string; limit?: number; offset?: number },
    ) => Promise<{
      ok: boolean;
      total: number;
      offset: number;
      limit: number;
      activity: Array<{
        playerName: string;
        uuid: string;
        joinedAt: string;
        leftAt: string | null;
        durationMs: number;
        active: boolean;
      }>;
    }>;
    getPlayerDirectory: (id:string) => Promise<{players:PlayerProfile[]; metrics:Awaited<ReturnType<Window['doal']['getPlayerAnalytics']>>}>;
    getPlayerAnalytics: (serverId: string) => Promise<{
      ok: boolean;
      generatedAt: number;
      summary: {
        totalPlayers: number;
        totalSessions: number;
        activeSessions: number;
        sessionsToday: number;
        totalPlaytimeMs: number;
        averagePlaytimeMs: number;
      };
      topPlayers: Array<{
        name: string;
        uuid: string;
        firstSeen: string;
        lastSeen: string;
        totalPlaytimeMs: number;
        sessions: number;
        averageSessionMs: number;
      }>;
      recentPlayers: Array<{
        name: string;
        uuid: string;
        lastSeen: string;
        totalPlaytimeMs: number;
      }>;
    }>;    getPlayerAccessLists: (serverId: string) => Promise<{
      ok: boolean;
      operators: Array<{
        uuid: string;
        name: string;
        created?: string;
        expires?: string;
        reason?: string;
      }>;
      whitelist: Array<{
        uuid: string;
        name: string;
        created?: string;
        expires?: string;
        reason?: string;
      }>;
      bans: Array<{
        uuid: string;
        name: string;
        created?: string;
        expires?: string;
        reason?: string;
      }>;
      whitelistEnabled: boolean;
    }>;
    updatePlayerAccess: (
      serverId: string,
      playerName: string,
      action: 'op' | 'deop' | 'whitelist' | 'unwhitelist' | 'ban' | 'unban',
    ) => Promise<{ ok: boolean; error?: string }>;    getPlayerBanList: (serverId: string) => Promise<{
      ok: boolean;
      bans: Array<{
        uuid: string;
        name: string;
        created: string;
        expires: string;
        reason: string;
        expired: boolean;
      }>;
    }>;
    temporarilyBanPlayer: (
      serverId: string,
      playerName: string,
      durationMinutes: number,
      reason?: string,
    ) => Promise<{ ok: boolean; error?: string; expiresAt?: string }>;    getPlayerDetails: (
      serverId: string,
      playerName: string,
    ) => Promise<{
      ok: boolean;
      details: {
        name: string;
        uuid: string;
        saved?:{health?:number;food?:number;lastDeath?:{dimension:string;x:number;y:number;z:number};savedAt:number};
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
    }>;    getPlayerModerationHistory: (
      serverId: string,
    ) => Promise<
      Array<{
        id: string;
        playerName: string;
        action: string;
        reason: string;
        timestamp: number;
      }>
    >;
    moderatePlayer: (
      serverId: string,
      playerName: string,
      action: string,
      reason?: string,
    ) => Promise<{ ok: boolean; error?: string }>;    getPlayerHistory: (serverId: string) => Promise<PlayerProfile[]>;
    savePlayerNotes: (
      serverId: string,
      playerKey: string,
      notes: string,
    ) => Promise<ServerActionResult>;
    updatePlayerList: (
      serverId: string,
      listName: string,
      action: string,
      playerName: string,
    ) => Promise<ServerActionResult>;
    healOfflinePlayer:(id:string,name:string)=>Promise<ServerActionResult>;
    teleportLastDeath:(id:string,name:string)=>Promise<ServerActionResult>;
    fileProgress:(id:string)=>Promise<{done:number;total:number}|null>;
    fileArchive:(id:string,mode:'create'|'extract',source:string,target:string)=>Promise<ServerActionResult>;
    backupArchiveLocation:(id:string)=>Promise<{destination:string;compressedOnly:boolean}>;
    backupArchiveSettings:(id:string,mode:'choose'|'clear'|'compressed-only'|'copy')=>Promise<ServerActionResult & {destination?:string;compressedOnly?:boolean;cancelled?:boolean}>;
    importBackupArchive:(id:string)=>Promise<ServerActionResult & {name?:string;cancelled?:boolean}>;
    configureWorldSeed:(id:string,world:string,seed:string)=>Promise<ServerActionResult>;
    transferItem:(id:string,mode:'copy'|'move'|'import'|'import-folder'|'export',source:string,target:string)=>Promise<ServerActionResult & {cancelled?:boolean}>;
    browseServerFolder: (
      serverId: string,
      relativePath?: string,
    ) => Promise<{
      ok: boolean;
      path?: string;
      entries?: {
        name: string;
        path: string;
        type: 'file' | 'directory';
        size: number;
        modifiedAt: number;
      }[];
      error?: string;
    }>;
    readServerTextFile: (
      serverId: string,
      relativePath: string,
    ) => Promise<{ ok: boolean; content?: string; size?: number; error?: string }>;
    writeServerTextFile: (
      serverId: string,
      relativePath: string,
      content: string,expected?:string,
    ) => Promise<ServerActionResult>;
    createServerFileItem: (
      serverId: string,
      relativePath: string,
      kind: 'file' | 'directory',
    ) => Promise<ServerActionResult>;
    renameServerFileItem: (
      serverId: string,
      relativePath: string,
      newName: string,
    ) => Promise<ServerActionResult>;
    deleteServerFileItem: (
      serverId: string,
      relativePath: string,
    ) => Promise<ServerActionResult>;
    getSoftwareVersions: (
      software: 'vanilla' | 'paper' | 'purpur' | 'fabric' | 'forge' | 'neoforge',
    ) => Promise<{
      ok: boolean;
      versions: string[];
      source?: string;
      error?: string;
    }>;
    installServerSoftware: (
      serverId: string,
      software: 'vanilla' | 'paper' | 'purpur' | 'fabric' | 'forge' | 'neoforge',
      version: string, activate?:boolean,
    ) => Promise<{
      ok: boolean;
      fileName?: string;
      software?: string;
      version?: string;
      build?: string | number;
      javaVersion?: number;
      sizeBytes?: number;
      checksumVerified?: boolean;
      message?: string;
      error?: string;
    }>;
    softwareRecovery:(id:string)=>Promise<{backup:string;previous:string;next:string;at:number}|null>;
    softwareRollback:(id:string)=>Promise<ServerActionResult & {previous?:string}>;
    repositoryUpdates: (id:string)=>Promise<{ok:boolean;error?:string;updates?:import('./repository').RepositoryUpdate[];skipped?:string[]}>;
    repositoryUpdate: (id:string,names:string[])=>Promise<{ok:boolean;error?:string;count?:number;warning?:string}>;
    repositorySearch: (id:string,query:string)=>Promise<{ok:boolean;error?:string;target?:import('./repository').RepositoryTarget;projects?:import('./repository').RepositoryProject[]}>;
    repositoryVersions: (id:string,project:string)=>Promise<{ok:boolean;error?:string;versions?:import('./repository').RepositoryRelease[]}>;
    repositoryInstall: (id:string,project:string,version:string)=>Promise<{ok:boolean;error?:string;fileName?:string;warning?:string}>;
    scanServerEcosystem: (serverId: string) => Promise<{
      ok: boolean;
      error?: string;
      software?: string;
      serverJars?: string[];
      items: {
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
      }[];
      warnings: string[];
      summary?: {
        mods: number;
        plugins: number;
        unknown: number;
        duplicates: number;
      };
    }>;

    getServerFiles: (serverId: string) => Promise<ServerFiles>;
    addServerFiles: (
      serverId: string,
      folder: string,
    ) => Promise<ServerActionResult & { cancelled?: boolean }>;
    removeServerFile: (
      serverId: string,
      folder: string,
      fileName: string,
    ) => Promise<ServerActionResult>;

    getCompanionConfig: () => Promise<DOALCompanionConfig>;
    installCompanionPlugin: (serverId: string) => Promise<DOALCompanionInstallResult>;
    getCompanionStatus: (serverId: string) => Promise<DOALCompanionStatus>;
    sendCompanionCommand: (
      serverId: string,
      type: string,
      payload?: Record<string, unknown>,
    ) => Promise<{ ok: boolean; id?: string; error?: string }>;
    getLastPOVFrame: (serverId: string, playerUuid?:string) => Promise<{
      serverId: string;
      dataUrl: string;
      updatedAt: number;
      playerUuid?:string;
      playerName?:string;
      kind?:'client';
    } | null>;
    onCompanionStatusChanged: (
      callback: (data: DOALCompanionStatus) => void,
    ) => () => void;
    onCompanionPlayerEvent: (
      callback: (data: DOALCompanionEvent) => void,
    ) => () => void;
    onPOVFrame: (
      callback: (data: { serverId: string; updatedAt: number }) => void,
    ) => () => void;    onServerOutput: (
      callback: (data: ServerConsoleEvent) => void,
    ) => () => void;
    onServerStatusChanged: (
      callback: (data: ServerRuntimeStatus) => void,
    ) => () => void;
  };
}
