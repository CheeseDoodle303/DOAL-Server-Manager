import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import started from 'electron-squirrel-startup';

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

const getServersFile = () =>
  path.join(app.getPath('userData'), 'servers.json');

async function loadServers(): Promise<ManagedServer[]> {
  try {
    const content = await fs.readFile(getServersFile(), 'utf8');
    const parsed: unknown = JSON.parse(content);

    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (item): item is ManagedServer =>
        item !== null &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.path === 'string',
    );
  } catch {
    return [];
  }
}

async function saveServers(servers: ManagedServer[]) {
  await fs.mkdir(app.getPath('userData'), { recursive: true });
  await fs.writeFile(getServersFile(), JSON.stringify(servers, null, 2), 'utf8');
}

function getServer(serverId: string, servers: ManagedServer[]) {
  if (typeof serverId !== 'string' || !serverId.trim()) {
    throw new Error('Invalid server ID.');
  }

  const server = servers.find(item => item.id === serverId);

  if (!server) throw new Error('Server not found.');

  return server;
}

function detectJava() {
  const result = spawnSync('java', ['-version'], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 5000,
  });

  const output = `${result.stderr ?? ''}\n${result.stdout ?? ''}`;
  const match = output.match(/version "([^"]+)"/i);

  return {
    installed: !result.error && result.status === 0,
    version: match?.[1] ?? null,
  };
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

  const lowerFiles = files.map(file => file.toLowerCase());
  const jarFiles = files.filter(file => file.toLowerCase().endsWith('.jar'));

  const hasServerProperties = lowerFiles.includes('server.properties');
  const hasEula = lowerFiles.includes('eula.txt');

  let software = 'Unknown';

  if (lowerFiles.some(file => file.includes('neoforge') && file.endsWith('.jar'))) {
    software = 'NeoForge';
  } else if (lowerFiles.some(file => file.includes('forge') && file.endsWith('.jar'))) {
    software = 'Forge';
  } else if (lowerFiles.some(file => file.includes('fabric') && file.endsWith('.jar'))) {
    software = 'Fabric';
  } else if (lowerFiles.some(file => file.startsWith('paper') && file.endsWith('.jar'))) {
    software = 'Paper';
  } else if (lowerFiles.some(file => file.startsWith('spigot') && file.endsWith('.jar'))) {
    software = 'Spigot';
  } else if (
    lowerFiles.includes('server.jar') ||
    lowerFiles.some(file => /^minecraft_server.*\.jar$/.test(file))
  ) {
    software = 'Vanilla (likely)';
  }

  let minecraftVersion: string | null = null;

  const versionPatterns = [
    /fabric-server-mc[.-](\d+\.\d+(?:\.\d+)?)/i,
    /paper[-_](\d+\.\d+(?:\.\d+)?)/i,
    /spigot[-_](\d+\.\d+(?:\.\d+)?)/i,
    /minecraft_server[.-](\d+\.\d+(?:\.\d+)?)/i,
    /forge[-_](\d+\.\d+(?:\.\d+)?)/i,
  ];

  for (const file of jarFiles) {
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
    const logPath = path.join(server.path, 'logs', 'latest.log');
    const log = await fs.readFile(logPath, 'utf8');
    const match = log.slice(0, 20000).match(
      /Starting minecraft server version ([\d.]+)/i,
    );

    if (match) minecraftVersion = match[1];
  } catch {
    // A log file is optional.
  }

  const java = detectJava();

  if (!jarFiles.length) notes.push('No server JAR files were found in the root folder.');
  if (software === 'Unknown') notes.push('Server software could not be identified.');
  if (!minecraftVersion) notes.push('Minecraft version could not be identified automatically.');
  if (!hasServerProperties) notes.push('server.properties was not found.');
  if (!java.installed) notes.push('Java was not detected. Install Java or add it to PATH.');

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

function getRuntimeStatus(serverId: string) {
  const runtime = runtimeStates.get(serverId) ?? {
    state: 'stopped' as const,
    startedAt: null,
    exitCode: null,
  };

  return {
    serverId,
    state: runtime.state,
    uptimeSeconds:
      runtime.startedAt && runtime.state === 'running'
        ? Math.floor((Date.now() - runtime.startedAt) / 1000)
        : 0,
    exitCode: runtime.exitCode,
    error: runtime.error ?? null,
  };
}

function broadcast(channel: string, data: unknown) {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(channel, data);
    }
  }
}

function broadcastStatus(serverId: string) {
  broadcast('servers:status-changed', getRuntimeStatus(serverId));
}

function sendConsole(serverId: string, stream: 'stdout' | 'stderr' | 'system', text: string) {
  broadcast('servers:console-output', {
    serverId,
    stream,
    text,
    timestamp: Date.now(),
  });
}

async function chooseServerJar(server: ManagedServer, window: BrowserWindow | null) {
  const files = await fs.readdir(server.path);
  const jars = files.filter(file => file.toLowerCase().endsWith('.jar'));

  if (!jars.length) {
    throw new Error('No server JAR files were found in this folder.');
  }

  if (jars.length === 1) return path.join(server.path, jars[0]);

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

  if (path.dirname(selected).toLowerCase() !== path.resolve(server.path).toLowerCase()) {
    throw new Error('Choose a JAR located directly inside the selected server folder.');
  }

  return selected;
}

async function confirmEula(server: ManagedServer, window: BrowserWindow | null) {
  const eulaPath = path.join(server.path, 'eula.txt');
  let content = '';

  try {
    content = await fs.readFile(eulaPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  if (/^\s*eula\s*=\s*true\s*$/im.test(content)) return;

  while (true) {
    const options = {
      type: 'warning' as const,
      title: 'Minecraft End User License Agreement',
      message: 'Minecraft server EULA acceptance is required.',
      detail:
        'Read the official agreement before continuing:\nhttps://aka.ms/MinecraftEULA\n\n' +
        'If you choose “Accept EULA & Continue”, DOAL will write eula=true to this server folder.',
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
      throw new Error('Server launch cancelled because the EULA was not accepted.');
    }

    const updated = /^\s*eula\s*=.*$/im.test(content)
      ? content.replace(/^\s*eula\s*=.*$/im, 'eula=true')
      : `${content.trimEnd()}${content.trim() ? '\n' : ''}eula=true\n`;

    await fs.writeFile(eulaPath, updated, 'utf8');
    return;
  }
}

function validateMemory(config: LaunchConfig) {
  const min = config.minMemoryGb ?? 1;
  const max = config.maxMemoryGb ?? 2;

  if (
    !Number.isInteger(min) ||
    !Number.isInteger(max) ||
    min < 1 ||
    max < 1 ||
    min > 64 ||
    max > 64 ||
    min > max
  ) {
    throw new Error('Memory must be whole numbers from 1 to 64 GB, with minimum memory no greater than maximum memory.');
  }

  return { min, max };
}

async function startServer(
  server: ManagedServer,
  config: LaunchConfig,
  window: BrowserWindow | null,
) {
  if (processes.has(server.id)) {
    throw new Error('This server is already starting or running.');
  }

  const java = detectJava();

  if (!java.installed) {
    throw new Error('Java was not found. Install a compatible Java version and make sure java is available in PATH.');
  }

  const memory = validateMemory(config);
  const jarPath = await chooseServerJar(server, window);

  await confirmEula(server, window);

  const stats = await fs.stat(jarPath);

  if (!stats.isFile()) throw new Error('The selected JAR is not a file.');

  const jarName = path.basename(jarPath);

  runtimeStates.set(server.id, {
    state: 'starting',
    startedAt: null,
    exitCode: null,
  });

  broadcastStatus(server.id);
  sendConsole(server.id, 'system', `Starting ${server.name} using ${jarName}...`);

  const child = spawn(
    'java',
    [`-Xms${memory.min}G`, `-Xmx${memory.max}G`, '-jar', jarName, 'nogui'],
    {
      cwd: server.path,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );

  processes.set(server.id, { child, server });

  child.stdout.on('data', (data: Buffer) => {
    sendConsole(server.id, 'stdout', data.toString('utf8'));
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

  child.once('error', error => {
    processes.delete(server.id);
    runtimeStates.set(server.id, {
      state: 'error',
      startedAt: null,
      exitCode: null,
      error: error.message,
    });

    broadcastStatus(server.id);
    sendConsole(server.id, 'system', `Failed to start server: ${error.message}`);
  });

  child.once('exit', (code, signal) => {
    processes.delete(server.id);

    runtimeStates.set(server.id, {
      state: 'stopped',
      startedAt: null,
      exitCode: code,
    });

    broadcastStatus(server.id);
    sendConsole(
      server.id,
      'system',
      `Server process exited (code: ${code ?? 'unknown'}, signal: ${signal ?? 'none'}).`,
    );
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

  if (!running) return { ok: true, alreadyStopped: true };

  const child = running.child;

  sendConsole(serverId, 'system', 'Sending graceful stop command...');

  try {
    if (child.stdin.writable) child.stdin.write('stop\n');
  } catch {
    // The process may already be closing.
  }

  const exited = new Promise<void>(resolve => {
    child.once('exit', () => resolve());
  });

  await Promise.race([
    exited,
    new Promise<void>(resolve => setTimeout(resolve, 10000)),
  ]);

  if (processes.has(serverId)) {
    sendConsole(serverId, 'system', 'Server did not stop in time. Requesting process termination...');
    child.kill();

    await Promise.race([
      exited,
      new Promise<void>(resolve => setTimeout(resolve, 2000)),
    ]);
  }

  return { ok: true };
}

ipcMain.handle('servers:get', async () => loadServers());

ipcMain.handle('servers:add-existing', async event => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) return null;

  const result = await dialog.showOpenDialog(window, {
    title: 'Select Minecraft server folder',
    properties: ['openDirectory'],
  });

  if (result.canceled || !result.filePaths[0]) return null;

  const folderPath = result.filePaths[0];
  const servers = await loadServers();

  const duplicate = servers.find(
    server => server.path.toLowerCase() === folderPath.toLowerCase(),
  );

  if (duplicate) return { error: 'This server folder has already been added.' };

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
  const propertiesPath = path.join(server.path, 'server.properties');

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
    'enable-command-block',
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

ipcMain.handle('servers:start', async (event, serverId: string, config: LaunchConfig = {}) => {
  try {
    const server = getServer(serverId, await loadServers());
    const window = BrowserWindow.fromWebContents(event.sender);
    return await startServer(server, config ?? {}, window);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.handle('servers:stop', async (_event, serverId: string) => {
  try {
    getServer(serverId, await loadServers());
    return await stopServer(serverId);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.handle('servers:restart', async (event, serverId: string, config: LaunchConfig = {}) => {
  try {
    const server = getServer(serverId, await loadServers());

    if (processes.has(serverId)) await stopServer(serverId);

    const window = BrowserWindow.fromWebContents(event.sender);
    return await startServer(server, config ?? {}, window);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.handle('servers:command', async (_event, serverId: string, command: string) => {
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
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.handle('servers:status', async (_event, serverId: string) => {
  getServer(serverId, await loadServers());
  return getRuntimeStatus(serverId);
});

ipcMain.handle('servers:statuses', async () => {
  const servers = await loadServers();
  return servers.map(server => getRuntimeStatus(server.id));
});

if (started) app.quit();

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 850,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.webContents.openDevTools();
  }
};

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  for (const [serverId, running] of processes) {
    sendConsole(serverId, 'system', 'DOAL is closing. Requesting server shutdown...');
    try {
      if (running.child.stdin.writable) running.child.stdin.write('stop\n');
    } catch {
      // Ignore processes that are already closing.
    }
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
