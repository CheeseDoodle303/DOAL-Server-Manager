import { app, type ipcMain, dialog, BrowserWindow } from 'electron';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createConnection } from 'node:net';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { atomicJson } from './scheduler';
import type { Point } from './operations';
export type HistoryPoint = { at: number; cpu: number | null; memory: number | null; players: number | null; tps: number | null; mspt: number | null };
const historyLimit = 1440;


type Sample = { id: string; pid: number; cpu: number | null; memory: number };
export type Monitor = {
  directory: string;
  disk: { free: number; total: number } | null;
  lan: string[];
  samples: Sample[];
  history?: Record<string, HistoryPoint[]>;
  check?: {
    host: string;
    bind: string;
    port: number;
    reachable: boolean;
    running: boolean;
  };
};
function location() {
  return path.join(app.getPath('userData'), 'server-directory.json');
}
export function defaultServerDirectory() {
  try {
    const value = JSON.parse(readFileSync(location(), 'utf8'));
    if (typeof value === 'string' && path.isAbsolute(value)) return value;
  } catch {}
  return app.getPath('documents');
}
function connections() {
  return [
    ...new Set(
      Object.values(os.networkInterfaces()).flatMap(
        (addrs) =>
          addrs
            ?.filter((a) => a.family === 'IPv4' && !a.internal)
            .map((a) => a.address) ?? [],
      ),
    ),
  ];
}
async function checkLocal(root: string, running: boolean, lan: string[]) {
  const file = path.join(root, 'server.properties');
  let properties = '';
  try {
    const info = await fs.lstat(file);
    if (!info.isFile() || info.size > 1024 * 1024)
      throw Error('Invalid server.properties');
    properties = await fs.readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const values = new Map(
    [
      ...properties.matchAll(
        /^[ \t]*(server-ip|server-port)[ \t]*=[ \t]*([^\r\n]*)$/gm,
      ),
    ].map((match) => [match[1], match[2].trim()]),
  );
  const bind = values.get('server-ip') || '0.0.0.0';
  const port = Number(values.get('server-port') ?? 25565);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('Invalid server-port in server.properties');
  const host = ['0.0.0.0', 'localhost'].includes(bind)
    ? '127.0.0.1'
    : bind === '::'
      ? '::1'
      : bind;
  if (!['127.0.0.1', '::1', ...lan].includes(host))
    throw Error('This binding is not a local interface. Check server-ip.');
  const reachable = await new Promise<boolean>((resolve, reject) => {
    const socket = createConnection({ host, port });
    const finish = (result: boolean) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(1800, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'ECONNREFUSED') finish(false);
      else
        reject(
          new Error(
            'Local connection check failed (' +
              error.code +
              '). Check the bind address and local firewall permissions.',
          ),
        );
    });
  });
  return { host, port, bind, running, reachable };
}
const previous = new Map<
  string,
  { pid: number; at: number; seconds: number }
>();
type ProcessInfo = { Id: number; WorkingSet64: number; CPU: number };
let cached: Promise<Sample[]> | undefined;
let next = 0;
function sample(active: { id: string; pid: number }[]) {
  const current = new Set(active.map((p) => p.id));
  for (const id of previous.keys()) if (!current.has(id)) previous.delete(id);
  if (!active.length || process.platform !== 'win32')
    return Promise.resolve([]);
  if (cached && Date.now() < next) return cached;
  next = Date.now() + 5000;
  cached = new Promise<Sample[]>((resolve) => {
    const ids = active
      .map((p) => p.pid)
      .filter((id) => Number.isSafeInteger(id) && id > 0);
    if (!ids.length) return resolve([]);
    const exe = path.join(
      process.env.SystemRoot ?? 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    );
    execFile(
      exe,
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Get-Process -Id ' +
          ids.join(',') +
          ' -ErrorAction SilentlyContinue | Select-Object Id,WorkingSet64,CPU | ConvertTo-Json -Compress',
      ],
      { timeout: 4000, windowsHide: true },
      (error, output) => {
        if (error) return resolve([]);
        try {
          const records: ProcessInfo[] = [JSON.parse(output)].flat();
          const byPid = new Map(records.map(row => [row.Id, row]));
          const processors = os.cpus().length;
          const at = Date.now();
          resolve(
            active.flatMap(({ id, pid }) => {
              const row = byPid.get(pid);
              if (!row || !Number.isFinite(row.WorkingSet64)) return [];
              const old = previous.get(id);
              const cpu =
                old &&
                old.pid === pid &&
                at > old.at &&
                Number.isFinite(row.CPU)
                  ? Math.min(
                      100,
                      Math.max(
                        0,
                        Math.round(
                          ((row.CPU - old.seconds) * 100000) /
                            (at - old.at) /
                            processors,
                        ),
                      ),
                    )
                  : null;
              if (Number.isFinite(row.CPU))
                previous.set(id, { pid, at, seconds: row.CPU });
              return [{ id, pid, cpu, memory: row.WorkingSet64 }];
            }),
          );
        } catch {
          resolve([]);
        }
      },
    );
  });
  return cached;
}
export function registerMonitor(
  ipc: Pick<typeof ipcMain, 'handle'>,
  load: () => Promise<{ id: string; path: string }[]>,
  processId: (id: string) => number | undefined,
  metrics: (id: string) => Pick<HistoryPoint, 'players' | 'tps' | 'mspt'>,
  observer?: { state:(id:string)=>Point['state']; companion:(id:string)=>number|null; observe:(rows:{id:string;point:Point}[])=>Promise<void> },
) {
  const file = path.join(app.getPath('userData'), 'monitor-history.json');
  let history: Record<string, HistoryPoint[]> = Object.create(null);
  let busy = false;
  let writable = true;
  const ready = fs.readFile(file, 'utf8').then(raw => {
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw Error('Invalid monitor history');
    for (const [id, rows] of Object.entries(saved)) {
      if (!Array.isArray(rows)) throw Error('Invalid monitor history rows');
      history[id] = rows.filter(p => p && Number.isFinite(p.at) && ['cpu','memory','players','tps','mspt'].every(k => p[k] === null || Number.isFinite(p[k]))).slice(-historyLimit);
    }
  }).catch(error => {
    if (error.code !== 'ENOENT') { writable = false; console.error('Monitor history preserved:', error); }
  });
  const collect = async () => {
    if (busy) return;
    busy = true;
    try {
      await ready;
      const servers = await load();
      const active = servers.flatMap(({id}) => { const pid = processId(id); return pid ? [{id,pid}] : []; });
      const samples = await sample(active);
      const byId = new Map(samples.map(s => [s.id,s]));
      let changed = servers.length !== Object.keys(history).length;
      const at = Date.now();
      const next: Record<string, HistoryPoint[]> = Object.create(null);
      for (const {id} of servers) {
        const rows = (history[id] ?? []).filter(p => p.at >= at - 86400000);
        if (rows.length !== history[id]?.length) changed = true;
        const pid = processId(id);
        if (pid) {
          changed = true;
          const s = byId.get(id)?.pid === pid ? byId.get(id) : undefined;
          rows.push({at, cpu:s?.cpu ?? null, memory:s?.memory ?? null, ...metrics(id)});
        }
        next[id] = rows.length > historyLimit ? rows.slice(-historyLimit) : rows;
      }
      history = next;
      if (writable && (changed || dirty)) {
        dirty = true;
        await atomicJson(file, history).then(()=>{dirty=false},error=>console.error('Could not save monitor history:',error));
      }
      if(observer){
        const rows:{id:string;point:Point}[]=[];
        const lan=connections();
        for(let offset=0;offset<servers.length;offset+=8){
          await Promise.all(servers.slice(offset,offset+8).map(async ({id,path:root})=>{
            const state=observer.state(id);const pid=processId(id);
            const s=byId.get(id)?.pid===pid?byId.get(id):undefined;
            const disk=await fs.statfs(root).catch(()=>null);
            const health=state==='running'?await checkLocal(root,true,lan).then(v=>v.reachable?1:0,()=>null):null;
            if(observer.state(id)!==state||processId(id)!==pid)return;
            const m=state==='running'?metrics(id):{players:null,tps:null,mspt:null};
            rows.push({id,point:{at,state,cpu:s?.cpu??null,memoryMiB:s?Math.round(s.memory/1048576):null,...m,diskGiB:disk?disk.bavail*disk.bsize/1073741824:null,health,companion:state==='running'?observer.companion(id):null}});
          }));
        }
        await observer.observe(rows);
      }
    } catch (error) { console.error('Monitor history sampling failed:', error); }
    finally { busy = false; }
  };
  let dirty = false;
  const timer = setInterval(() => void collect(), 60000);
  timer.unref();
  app.once?.('before-quit', () => clearInterval(timer));
  void collect();
  ipc.handle(
    'monitor:read',
    async (event, id?: string, includeHistory = true): Promise<Monitor> => {
      if (event.senderFrame !== event.sender.mainFrame)
        throw Error('Invalid frame');
      const servers = await load();
      const lan = connections();
      const directory = defaultServerDirectory();
      if (id !== undefined) {
        const target = servers.find((s) => s.id === id);
        if (!target) throw Error('Server not found');
        return {
          directory,
          lan,
          samples: [],
          disk: null,
          check: await checkLocal(target.path, !!processId(id), lan),
        };
      }
      const stats = await fs.statfs(directory).catch(() => null);
      const disk = stats
        ? {
            free: stats.bavail * stats.bsize,
            total: stats.blocks * stats.bsize,
          }
        : null;
      const samples = await sample(
        servers.flatMap(({ id }) => {
          const pid = processId(id);
          return pid ? [{ id, pid }] : [];
        }),
      );
      if (!includeHistory) return { directory, lan, disk, samples };
      await ready;
      return { directory, lan, disk, samples, history: Object.fromEntries(servers.map(({id}) => [id, history[id] ?? []])) };
    },
  );
  ipc.handle('monitor:action', async (event, action: string) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || event.senderFrame !== win.webContents.mainFrame)
      throw Error('Invalid frame');
    if (action === 'get') return defaultServerDirectory();
    if (action !== 'choose' && action !== 'reset')
      throw Error('Invalid action');
    let folder = app.getPath('documents');
    if (action === 'choose') {
      const chosen = await dialog.showOpenDialog(win, {
        properties: ['openDirectory'],
        title: 'Default folder for new servers',
        defaultPath: defaultServerDirectory(),
      });
      if (chosen.canceled) return defaultServerDirectory();
      folder = chosen.filePaths[0];
    }
    const temp = location() + '.' + randomUUID() + '.tmp';
    await fs.writeFile(temp, JSON.stringify(folder), { flag: 'wx' });
    await fs.rename(temp, location());
    return folder;
  });
}
