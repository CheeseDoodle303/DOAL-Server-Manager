import { contextBridge, ipcRenderer } from 'electron';

type LaunchConfig = {
  minMemoryGb?: number;
  maxMemoryGb?: number;
};

contextBridge.exposeInMainWorld('doal', {
  getServers: () => ipcRenderer.invoke('servers:get'),
  addExistingServer: () => ipcRenderer.invoke('servers:add-existing'),
  detectServer: (serverId: string) =>
    ipcRenderer.invoke('servers:detect', serverId),
  getServerProperties: (serverId: string) =>
    ipcRenderer.invoke('servers:properties', serverId),

  startServer: (serverId: string, config?: LaunchConfig) =>
    ipcRenderer.invoke('servers:start', serverId, config),
  stopServer: (serverId: string) =>
    ipcRenderer.invoke('servers:stop', serverId),
  restartServer: (serverId: string, config?: LaunchConfig) =>
    ipcRenderer.invoke('servers:restart', serverId, config),
  sendServerCommand: (serverId: string, command: string) =>
    ipcRenderer.invoke('servers:command', serverId, command),
  getServerStatus: (serverId: string) =>
    ipcRenderer.invoke('servers:status', serverId),
  getServerStatuses: () =>
    ipcRenderer.invoke('servers:statuses'),

  onServerOutput: (callback: (data: ServerConsoleEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: ServerConsoleEvent) => callback(data);
    ipcRenderer.on('servers:console-output', listener);
    return () => ipcRenderer.removeListener('servers:console-output', listener);
  },

  onServerStatusChanged: (callback: (data: ServerRuntimeStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: ServerRuntimeStatus) => callback(data);
    ipcRenderer.on('servers:status-changed', listener);
    return () => ipcRenderer.removeListener('servers:status-changed', listener);
  },
});
