import { useEffect, useMemo, useState } from 'react';
import type { Monitor, HistoryPoint } from './monitor';
import { Server } from 'lucide-react';


type Point = {
  cpu: number | null;
  memory: number | null;
  players: number | null;
  tps?: number | null;
  mspt?: number | null;
};
type World = {
  status: ServerRuntimeStatus;
  companion?: DOALCompanionStatus;
  sample?: Monitor['samples'][number];
  history: Point[];
};
export function useMonitor(servers: ManagedServer[], charts: boolean) {
  const [data, set] = useState<Record<string, World>>({});
  const [system, setSystem] = useState<SystemStats>();
  const [host, setHost] = useState<Monitor>();
  const [error, report] = useState('');
  useEffect(() => {
    let active = true;
    const companions = new Map<string, DOALCompanionStatus>();
    const off = window.doal.onCompanionStatusChanged((next) =>
      companions.set(next.serverId, next),
    );
    const load = async () => {
      for (const server of servers) {
        if (!active) return;
        try {
          const status = await window.doal.getCompanionStatus(server.id);
          if (!companions.has(server.id)) companions.set(server.id, status);
        } catch {}
      }
    };
    void load();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let polling=false, deferred=false;
    let first = true;
    const states=new Map<string,string>();
    const requestRefresh=()=>{
      clearTimeout(timer);
      if(!active||document.hidden)return;
      if(polling){deferred=true;return;}
      timer=setTimeout(poll,100);
    };
    let nextHistory = 0;
    const poll = async () => {
      if(!active||polling)return;
      polling=true;
      let period=5000;
      try {
        if (first || !document.hidden) {
          first = false;
          const withHistory = charts && Date.now() >= nextHistory;
          const [stats, statuses, monitor] = await Promise.all([
            window.doal.getSystemStats(),
            window.doal.getServerStatuses(),
            window.doal.monitor(undefined, withHistory),
          ]);
          if (!active) return;
          for(const status of statuses)states.set(status.serverId,status.state);
          if(statuses.every(s=>s.state==='stopped'))period=15000;
          setSystem(stats);
          report('');
          if (withHistory) nextHistory = Date.now() + 60000;
          setHost(old => withHistory ? monitor : {...monitor, history: charts ? old?.history : undefined});
          report('');
          const samplesById = new Map(monitor.samples.map((sample) => [sample.id, sample]));
          set((old) =>
            Object.fromEntries(
              statuses.map((status) => {
                const id = status.serverId;
                const sample = status.state === 'running' ? samplesById.get(id) : undefined;
                const last = companions.get(id);
                const companion =
                  last?.connected && Date.now() - (last.lastSeen ?? 0) < 15000
                    ? last
                    : undefined;
                const point = {
                  cpu: sample?.cpu ?? null,
                  memory: sample?.memory ?? null,
                  players: status.state === 'running' ? companion?.playersOnline ?? status.onlineNames?.length ?? null : 0,
                };
                const history = [...(old[id]?.history ?? []), point].slice(-60);
                return [id, { status, companion, sample, history }];
              }),
            ),
          );
        }
      } catch (e) {
        if (active) report(String(e));
      } finally {
        polling=false;
        if(active&&!document.hidden)timer=setTimeout(poll,deferred?100:period);
        deferred=false;
      }
    };
    const offRuntime=window.doal.onServerStatusChanged(status=>{
      if(states.get(status.serverId)===status.state)return;
      states.set(status.serverId,status.state);
      requestRefresh();
    });
    document.addEventListener('visibilitychange',requestRefresh);
    void poll();
    return () => {
      document.removeEventListener('visibilitychange',requestRefresh);
      offRuntime();
      active = false;
      clearTimeout(timer);
      off();
    };
  }, [servers, charts]);
  const connected = Object.values(data).filter((v) => v.companion);
  return {
    system,
    host,
    data,
    error,
    connected: connected.length,
    online: Object.values(data).reduce(
      (n, v) => n + (v.status.state === 'running' ? v.companion?.playersOnline ?? v.status.onlineNames?.length ?? 0 : 0),
      0,
    ),
    running: Object.values(data).filter((v) => v.status.state === 'running')
      .length,
  };
}
function Graph({
  history,
  metric,
  label,
}: {
  history: Point[];
  metric: keyof Point;
  label: string;
}) {
  const values = history.map((p) => p[metric] ?? null);
  const max =
    metric === 'cpu' ? 100 : metric === 'tps' ? 20 : Math.max(1, ...values.map((v) => v ?? 0));
  if (!values.some((v) => v !== null)) return null;
  return (
    <div className="monitor-chart">
      <small>{label} <strong>{values.at(-1)==null ? 'Unavailable' :
        metric==='memory' ? Math.round(values.at(-1)! / 1048576) : Number(values.at(-1)!.toFixed(2))}</strong></small>
      <svg
        viewBox="0 0 240 40"
        role="img"
        aria-label={label + ' over the last ' + values.length + ' samples'}
        preserveAspectRatio="none"
      >
        {values.map((v, i) =>
          v === null ? null : (
            <rect
              key={i}
              x={240 - (values.length - i) * 4}
              y={39 - (v / max) * 38}
              width="3"
              height={1 + (v / max) * 38}
            >
              <title>
                {metric === 'memory' ? Math.round(v / 1048576) + ' MB' : v}
              </title>
            </rect>
          ),
        )}
      </svg>
    </div>
  );
}
let scans = Promise.resolve();
function queueDashboardScan(task: () => Promise<void>) {
  scans = scans.then(task, task);
}
export function ServerMonitor({
  server,
  stored = [],
  charts,
  world,
  onOpen,
}: {
  server: ManagedServer;
  stored?: HistoryPoint[];
  charts: boolean;
  world?: World;
  onOpen: () => void;
}) {

  const [info, setInfo] = useState<ServerDetection>();
  const [backup, setBackup] = useState('');
  const [note, report] = useState('');
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<Monitor>();
  const [range, setRange] = useState(60);
  const chartPoints = useMemo(() => {
    if (!charts) return [];
    const cutoff = Date.now() - range * 60000;
    const points = stored.filter(p => p.at >= cutoff);
    const stride = Math.max(1, Math.ceil(points.length / 60));
    return points.filter((_,j) => j % stride === 0);
  }, [range, stored, charts]);
  const status = world?.status;
  const running = status?.state === 'running';
  const seconds = status?.uptimeSeconds ?? 0;
  const uptime =
    Math.floor(seconds / 3600) +
    'h ' +
    (Math.floor(seconds / 60) % 60) +
    'm ' +
    (seconds % 60) +
    's';
  const companion = world?.companion;
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [details, list] = await Promise.all([
          window.doal.detectServer(server.id),
          window.doal.getBackups(server.id),
        ]);
        if (!active) return;
        setInfo(details);
        const latest = Math.max(0, ...list.map((b) => b.createdAt));
        setBackup(
          latest
            ? 'Last backup ' + new Date(latest).toLocaleString()
            : 'No backups',
        );
      } catch (e) {
        if (active) report(String(e));
      }
    };
    const timer = setTimeout(
      () =>
        queueDashboardScan(async () => {
          if (active) await load();
        }),
      250,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [server.id]);
  useEffect(() => setCheck(undefined), [status?.state]);
  async function action(
    type: 'startServer' | 'stopServer' | 'restartServer' | 'test',
  ) {
    setBusy(true);
    report('');
    try {
      if (type === 'test') {
        setCheck(await window.doal.monitor(server.id));
        return;
      }
      const result = await window.doal[type](server.id);
      if (!result.ok) throw Error(result.error);
      report('Request sent. Dashboard updates every five seconds.');
    } catch (e) {
      report(String(e));
    } finally {
      setBusy(false);
    }
  }
  const test = check?.check;
  const addresses =
    test?.bind === '0.0.0.0' ? (check?.lan ?? []) : test ? [test.host] : [];
  return (
    <article className="monitor-block">
      <div className="monitor-bar">
        <button className="server-row server-row-button" onClick={onOpen}>
          <span className="server-row-icon">
            <Server size={19} />
          </span>
          <span className="server-row-info">
            <strong>{server.name}</strong>
            <span>
              {info
                ? [info.software, info.minecraftVersion]
                    .filter(Boolean)
                    .join(' · ')
                : server.path}
            </span>
          </span>
          <span className={'server-status runtime-' + status?.state}>
            {status?.state ?? 'Checking'}
          </span>
        </button>
        <div className="server-controls">
          <button
            className="secondary-button"
            disabled={!status || busy}
            onClick={() =>
              action(
                running || status?.state === 'starting'
                  ? 'stopServer'
                  : 'startServer',
              )
            }
          >
            {running || status?.state === 'starting' ? 'Stop' : 'Start'}
          </button>
          {running && (
            <button
              className="secondary-button"
              disabled={busy}
              onClick={() => action('restartServer')}
            >
              Restart
            </button>
          )}
        </div>
      </div>
      <div className="monitor-meta">
        {running && <span>Up {uptime}</span>}
        <span>
          {companion
            ? 'Companion online · ' + companion.playersOnline + ' players'
            : 'Companion offline'}
        </span>
        {companion?.tps != null && <span>{companion.tps.toFixed(1)} TPS</span>}
        {companion?.mspt != null && (
          <span>{companion.mspt.toFixed(2)} MSPT</span>
        )}
        {world?.sample && (
          <span>
            {world.sample.cpu ?? '…'}% CPU ·{' '}
            {Math.round(world.sample.memory / 1048576)} MB
          </span>
        )}
        <span>{backup}</span>
        <button
          className="secondary-button"
          disabled={busy}
          onClick={() => action('test')}
        >
          Test local port
        </button>
      </div>
      {charts && world && (
        <div className="monitor-charts">
          {(['cpu', 'memory', 'players'] as const).map((metric, i) => (
            <Graph
              key={metric}
              metric={metric}
              label={['CPU %', 'Memory · MB', 'Players'][i]}
              history={world.history}
            />
          ))}
        </div>
      )}
      {charts && stored.length > 0 && (
        <div className="monitor-detail">
          <strong>Recorded performance history</strong>{' '}
          <select aria-label="History range" value={range} onChange={e => setRange(Number(e.target.value))}>
            <option value={60}>Last hour</option><option value={360}>Last 6 hours</option><option value={1440}>Last 24 hours</option>
          </select>
          <div className="monitor-charts">
            {(['cpu','memory','players','tps','mspt'] as const).map((metric,i) => {
              return <Graph key={metric} metric={metric} label={['CPU %','Memory · MB','Players','TPS','MSPT'][i]} history={chartPoints} />;
            })}
          </div>
          <small>One sample per minute while DOAL and the server are running. Missing measurements are not zero.</small>
        </div>
      )}
      {test && (
        <div className="monitor-detail">
          <strong>
            {test.host}:{test.port} ·{' '}
            {test.reachable
              ? test.running
                ? 'TCP connection succeeded'
                : 'Port in use by another process'
              : test.running
                ? 'No response yet'
                : 'No local listener detected'}
          </strong>
          <p>
            Configured binding {test.bind}.{' '}
            {addresses.length
              ? 'Local addresses ' +
                addresses.map((ip) => ip + ':' + test.port).join(', ')
              : 'No LAN address detected.'}
          </p>
          <p>
            For LAN play, use a reachable LAN address on the same network. Check
            the server binding and existing Java firewall permissions. Internet
            access also depends on your router and provider. This test checks
            TCP locally only and changes no network settings.
          </p>
        </div>
      )}
      {(note || status?.error) && (
        <div role="status" className="monitor-detail">
          {status?.error || note}
        </div>
      )}
    </article>
  );
}
