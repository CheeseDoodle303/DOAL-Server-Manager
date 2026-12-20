/// <reference types="@electron-forge/plugin-vite/forge-vite-env" />

declare module '*.css';

type ManagedServer = {
  id: string;
  name: string;
  path: string;
};

type AddServerResult =
  | { server: ManagedServer }
  | { error: string }
  | null;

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
  minMemoryGb?: number;
  maxMemoryGb?: number;
};

type ServerRuntimeStatus = {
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

interface Window {
  doal: {
    getServers: () => Promise<ManagedServer[]>;
    addExistingServer: () => Promise<AddServerResult>;
    detectServer: (serverId: string) => Promise<ServerDetection>;
    getServerProperties: (serverId: string) => Promise<ServerProperties>;

    startServer: (serverId: string, config?: LaunchConfig) => Promise<ServerActionResult>;
    stopServer: (serverId: string) => Promise<ServerActionResult>;
    restartServer: (serverId: string, config?: LaunchConfig) => Promise<ServerActionResult>;
    sendServerCommand: (serverId: string, command: string) => Promise<ServerActionResult>;
    getServerStatus: (serverId: string) => Promise<ServerRuntimeStatus>;
    getServerStatuses: () => Promise<ServerRuntimeStatus[]>;

    onServerOutput: (callback: (data: ServerConsoleEvent) => void) => () => void;
    onServerStatusChanged: (callback: (data: ServerRuntimeStatus) => void) => () => void;
  };
}
