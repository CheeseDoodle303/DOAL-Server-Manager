
import doalLogo from './assets/doal-logo.png';

import AccountPanel, { AccountWelcome, useSignIn } from './AccountPanel';
import { hasAccess, type Account } from './accountTypes';
import './remote.css';
import { lazy, Suspense, useMemo, type ComponentType } from 'react';

function onDemand<P extends object>(load: () => Promise<{default: ComponentType<P>}>) {
  const Panel = lazy(load);
  return function DeferredPanel(props:P) {
    return <Suspense fallback={<p role="status" className="panel-loading">Loading panel...</p>}><Panel {...props}/></Suspense>;
  };
}
const RemotePanel = onDemand(() => import('./RemotePanel'));
const CreateServer = onDemand(() => import('./CreateServer'));
const Automation = onDemand(() => import('./Automation'));
const ServerPermissions = onDemand(() => import('./ServerPermissions'));
const SoftwarePanel = onDemand(() => import('./SoftwarePanel'));
const RepositoryPanel = onDemand(async () => ({default: (await import('./RepositoryPanel')).RepositoryPanel}));
import AccessPanel from './AccessPanel';


import FileManager from './FileManager';
import {sizeLabel} from './FileManager';
import Diagnostics from './Diagnostics';
import ConsoleTools from './ConsoleTools';

import CompanionPanel from './CompanionPanel';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Server,
  Settings,
  Users,
  Plus,
  Search,
  ChevronRight,
  ChevronDown,
  Activity,
  Cpu,
  HardDrive,
  UserCircle,
  FolderOpen,
  ArrowLeft,
  Terminal,
  Globe,
  Archive,
  Puzzle,
  Play,
  Square,
  RefreshCw,
  AlertCircle,
  FileText,
} from 'lucide-react';

import {ActivityCenter,Appearance,Recent,usePreferences} from './ActivityCenter'
import {ServerMonitor,useMonitor} from './ServerMonitor'
import DesktopSettings from './DesktopSettings'

type Page = 'Dashboard' | 'Servers' | 'Settings' | 'Accounts';
type ServerTab =
  | 'Console'
  | 'Players'
  | 'Worlds'
  | 'Backups'
  | 'Files'
  | 'Automation'
  | 'Software'
  | 'Companion'
  | 'Mods & Plugins'
  | 'Permissions'
  | 'Settings';

const serverTabs: { name: ServerTab; icon: ReactNode }[] = [
  { name: 'Console', icon: <Terminal size={16} /> },
  { name: 'Players', icon: <Users size={16} /> },
  { name: 'Worlds', icon: <Globe size={16} /> },
  { name: 'Backups', icon: <Archive size={16} /> },
  { name: 'Files', icon: <FolderOpen size={16} /> },
  { name: 'Automation', icon: <RefreshCw size={16} /> },
  { name: 'Software', icon: <HardDrive size={16} /> },
  { name: 'Companion', icon: <Activity size={16} /> },
  { name: 'Mods & Plugins', icon: <Puzzle size={16} /> },
  { name: 'Permissions', icon: <Users size={16} /> },
  { name: 'Settings', icon: <Settings size={16} /> },
];

export default function App() {
  const auth = useSignIn();
  const account = auth.status?.account;
  const [remoteOpen,setRemoteOpen]=useState(false);
  useEffect(()=>{let active=true;void window.doal.remoteClient('state').then(raw=>{const state=raw as import('./remoteTypes').ClientState;if(active&&state.remembered)setRemoteOpen(true);}).catch(()=>{});return()=>{active=false;};},[]);
  const remoteEntry = <button className="secondary-button remote-entry" aria-haspopup="dialog"
    aria-label="Remote management" aria-expanded={remoteOpen} onClick={()=>setRemoteOpen(true)}>
    Remote<span>management</span>
  </button>;
  return <>{account ? <DesktopApp key={account.id} account={account} auth={auth} remoteEntry={remoteEntry} /> : <AccountWelcome auth={auth} remoteEntry={remoteEntry} />}
    {remoteOpen&&<RemotePanel owner={account?.role==='owner'} onClose={()=>setRemoteOpen(false)} />}
  </>;
}

function DesktopApp({ account, auth, remoteEntry }: { account: Account; remoteEntry: ReactNode; auth: ReturnType<typeof useSignIn> }) {
  const owner = account.role === 'owner';
  const [page, setPage] = useState<Page>(owner ? 'Dashboard' : 'Servers');
  const [accountOpen, setAccountOpen] = useState(false);
  const [servers, setServers] = useState<ManagedServer[]>([]);
  const [selectedServer, setSelectedServer] = useState<ManagedServer | null>(
    null,
  );
  const [previousPage, setPreviousPage] = useState<Page>('Dashboard');
  const [serverTabHistory, setServerTabHistory] = useState<ServerTab[]>([]);
  const [serverTab, setServerTab] = useState<ServerTab>('Console');
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    window.doal
      .getServers()
      .then(setServers)
      .catch(() => setError('Could not load your saved servers.'))
      .finally(() => setLoading(false));
  }, []);

  const [creating, setCreating] = useState(false);
  async function handleAddExisting(create = false) {
    if (create) { setCreating(true); return; }
    setError('');
    setAdding(true);
    try {
      const result = await window.doal.addExistingServer(create);
      if (!result) return;
      if ('error' in result) {
        setError(result.error);
        return;
      }
      setServers((current) => [...current, result.server]);
      setPage('Servers');
      if (create) {
        openServer(result.server, 'Servers');
        setServerTab('Software');
      }
    } catch {
      setError('Something went wrong while adding the server.');
    } finally {
      setAdding(false);
    }
  }

  function openServer(server: ManagedServer, origin: Page) {
    setPreviousPage(origin);
    setServerTabHistory([]);
    setSelectedServer(server);
    setServerTab(owner || hasAccess(account, server.id, 'console-read') ? 'Console'
      : hasAccess(account, server.id, 'players') ? 'Players'
        : hasAccess(account, server.id, 'worlds') ? 'Worlds'
          : hasAccess(account, server.id, 'backups') ? 'Backups' : hasAccess(account,server.id,'software-read')?'Software':hasAccess(account,server.id,'repository-read')?'Mods & Plugins':hasAccess(account,server.id,'monitor-read')?'Automation':'Console');
  }

  function navigateServerTab(nextTab: ServerTab) {
    if (nextTab === serverTab) return;

    setServerTabHistory((history) => [...history, serverTab]);
    setServerTab(nextTab);
  }

  function goBack() {
    if (serverTabHistory.length > 0) {
      const previousTab = serverTabHistory[serverTabHistory.length - 1];
      setServerTabHistory((history) => history.slice(0, -1));
      setServerTab(previousTab);
      return;
    }

    setSelectedServer(null);
    setPage(previousPage);
  }

  return (
    <div className="app">
      {creating && <CreateServer onClose={() => setCreating(false)} onCreated={(server) => { setServers(current => [...current, server]); setPage('Servers'); }} onOpen={(server) => { setCreating(false); openServer(server, 'Servers'); setServerTab('Software'); }} />}
      <main className="main">
        <header className="top-navigation">
          <nav className="nav-tabs">
            <img className="doal-nav-logo" src={doalLogo} alt="DOAL" width={36} height={36} />
            {((owner ? ['Dashboard', 'Servers', 'Settings'] : ['Servers']) as Page[]).map((item) => (
              <button
                key={item}
                aria-current={page===item&&!selectedServer?'page':undefined}
                className={
                  page === item && !selectedServer
                    ? 'top-tab active'
                    : 'top-tab'
                }
                onClick={() => {
                  setSelectedServer(null);
                  setPage(item);
                }}
              >
                {item}
              </button>
            ))}
          </nav>

          {remoteEntry}
          {owner && <ActivityCenter servers={servers} open={(server,category)=>{
            openServer(server,page)
            if(/companion/i.test(category))setServerTab('Companion')
            else if(/backup/i.test(category))setServerTab('Backups')
            else if(/schedule|discord|automation|alert|recovery/i.test(category))setServerTab('Automation')
            else if(/player/i.test(category))setServerTab('Players')
          }}/>}
          <div className="account-area" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setAccountOpen(false);
          }} onKeyDown={event => {
            if (event.key === 'Escape' && accountOpen) {
              event.currentTarget.querySelector('button')?.focus();
              setAccountOpen(false);
            }
          }}>
            <button className="account-button" aria-expanded={accountOpen} aria-controls="doal-account-menu"
              onClick={() => setAccountOpen(!accountOpen)}>
              <UserCircle size={19} /><span>Account</span><ChevronDown size={14} />
            </button>
            {accountOpen && <div className="account-menu" id="doal-account-menu">
              <div className="account-menu-profile"><strong>{account.name}</strong><span>{account.role}</span></div>
              <button onClick={() => { setSelectedServer(null); setPage("Accounts"); setAccountOpen(false); }}>
                <UserCircle size={15} /> Manage accounts
              </button>
              <button disabled={auth.busy} onClick={() => {
                setAccountOpen(false);
                void auth.run("logout").then(ok => { if (!ok) { setSelectedServer(null); setPage("Accounts"); } });
              }}>Sign out</button>
            </div>}
          </div>
        </header>

        <div className="content">
          {error && (
            <div className="error-message">
              {error}
              <button onClick={() => setError('')}>Dismiss</button>
            </div>
          )}

          {selectedServer ? (
            <ServerWorkspace
              key={selectedServer.id}
              server={selectedServer}
              account={account}
              activeTab={serverTab}
              onTabChange={navigateServerTab}
              onBack={goBack}
              onUpdate={(updated) => {
                setServers((current) =>
                  updated
                    ? current.map((item) =>
                        item.id === updated.id ? updated : item,
                      )
                    : current.filter((item) => item.id !== selectedServer.id),
                );
                setSelectedServer(updated);
                if (!updated) setPage('Servers');
              }}
            />
          ) : (
            <>
              {page === 'Dashboard' && (
                <Dashboard
                  servers={servers}
                  loading={loading}
                  adding={adding}
                  onAdd={handleAddExisting}
                  onServers={() => setPage('Servers')}
                  onOpenServer={(server) => openServer(server, 'Dashboard')}
                />
              )}
              {page === 'Servers' && (
                <Servers
                  servers={servers}
                  loading={loading}
                  adding={adding}
                  onAdd={handleAddExisting}
                  owner={owner}
                  onOpenServer={(server) => openServer(server, 'Servers')}
                />
              )}
              {page === 'Settings' && <SettingsPage />}
              {page === 'Accounts' && <AccountPanel account={account} auth={auth} servers={servers} />}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function Dashboard({
  servers,
  loading,
  adding,
  onAdd,
  onServers,
  onOpenServer,
}: {
  servers: ManagedServer[];
  loading: boolean;
  adding: boolean;
  onAdd: (create?: boolean) => void;
  onServers: () => void;
  onOpenServer: (server: ManagedServer) => void;
}) {
  const {value}=usePreferences()
  const {system:systemStats,host,data,error,online,running}=useMonitor(servers,value.charts)
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">OVERVIEW</div>
          <h1>Dashboard</h1>
          <p>Manage your Minecraft servers from one place.</p>
        </div>
        <div className="server-controls">
          <button
            className="secondary-button"
            onClick={() => onAdd(false)}
            disabled={adding}
          >
            Add existing
          </button>
          <button
            className="primary-button"
            onClick={() => onAdd(true)}
            disabled={adding}
          >
            <Plus size={16} /> New server
          </button>
        </div>
      </div>

      {error&&<div className="error-message" role="alert">{error}</div>}
      <div className="stats-grid">
        <Stat icon={<Server/>} label="Total servers" value={loading?'...':String(servers.length)} detail="Registered locally"/>
        <Stat icon={<Activity/>} label="Running servers" value={systemStats?String(running):'...'} detail="Managed processes"/>
        <Stat icon={<Users/>} label="Online players" value={String(online)} detail="Companion or console tracking"/>
        <Stat icon={<Cpu/>} label="System CPU" value={systemStats?systemStats.cpuPercent+'%':'...'} detail={systemStats?Math.round(systemStats.memoryUsed/systemStats.memoryTotal*100)+'% system RAM':'Loading usage'}/>
      </div>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Your servers</h2>
            <p>Select a server to open its workspace.</p>
          </div>
          <button className="secondary-button" onClick={onServers}>
            View all <ChevronRight size={15} />
          </button>
        </div>
        {loading ? (
          <div className="simple-empty">Loading servers...</div>
        ) : servers.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <Server size={25} />
            </div>
            <h3>No servers yet</h3>
            <p>Add an existing Minecraft server folder to get started.</p>
            <button
              className="primary-button"
              onClick={() => onAdd(false)}
              disabled={adding}
            >
              <Plus size={16} /> Add your first server
            </button>
          </div>
        ) : (
          <div className="server-list">
            {servers.map(server=><ServerMonitor key={server.id} server={server} charts={value.charts} stored={host?.history?.[server.id]} world={data[server.id]} onOpen={()=>onOpenServer(server)}/>)}
          </div>
        )}
      </section>

      <div className="bottom-grid" style={{gridTemplateColumns:value.activity&&value.system?undefined:'1fr'}}>
        {value.activity&&<section className="panel"><h2>Recent activity</h2><Recent servers={servers} open={onOpenServer}/></section>}
        {value.system&&<section className="panel"><h2>System resources</h2>
        <div className="resource-row"><HardDrive size={17}/><span title={host?.directory}>Default drive</span><strong>{host?.disk?(host.disk.free/1073741824).toFixed(1)+' / '+(host.disk.total/1073741824).toFixed(1)+' GB free':'Unavailable'}</strong></div>
        <div className="resource-row"><Cpu size={17}/><span>RAM used</span><strong>{systemStats?(systemStats.memoryUsed/1073741824).toFixed(1)+' / '+(systemStats.memoryTotal/1073741824).toFixed(1)+' GB':'...'}</strong></div>
        <div className="resource-row"><Globe size={17}/><span>Local IPv4</span><strong>{host?.lan.join(', ')||'Unavailable'}</strong></div>
        </section>}
      </div>
    </>
  )
}

function Stat({
  icon,
  label,
  value,
  detail,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        {icon}
        <span>{label}</span>
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-detail">{detail}</div>
    </div>
  );
}

function ServerRow({
  server,
  onClick,
}: {
  server: ManagedServer;
  onClick: () => void;
}) {
  return (
    <button className="server-row server-row-button" onClick={onClick}>
      <div className="server-row-icon">
        <Server size={19} />
      </div>
      <div className="server-row-info">
        <strong>{server.name}</strong>
        <span>{server.path}</span>
      </div>
      <span className="server-status">Added</span>
      <ChevronRight size={17} />
    </button>
  );
}

function Servers({
  servers,
  owner,
  loading,
  adding,
  onAdd,
  onOpenServer,
}: {
  servers: ManagedServer[];
  owner: boolean;
  loading: boolean;
  adding: boolean;
  onAdd: (create?: boolean) => void;
  onOpenServer: (server: ManagedServer) => void;
}) {
  const [search, setSearch] = useState('');
  const filteredServers = servers.filter(
    (server) =>
      server.name.toLowerCase().includes(search.toLowerCase()) ||
      server.path.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">MANAGEMENT</div>
          <h1>Servers</h1>
          <p>{owner ? "Add, organize, and manage your Minecraft servers." : "Minecraft servers assigned to your account."}</p>
        </div>
        {owner && <div className="server-controls">
          <button
            className="secondary-button"
            onClick={() => onAdd(false)}
            disabled={adding}
          >
            Add existing
          </button>
          <button
            className="primary-button"
            onClick={() => onAdd(true)}
            disabled={adding}
          >
            <Plus size={16} /> New server
          </button>
        </div>}
      </div>
      <section className="panel">
        <div className="server-toolbar">
          <div className="search-box">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search servers" placeholder="Search servers..."
            />
          </div>
          <span className="muted">{servers.length} servers</span>
        </div>
        {loading ? (
          <div className="simple-empty">Loading servers...</div>
        ) : filteredServers.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              {servers.length === 0 ? (
                <Server size={25} />
              ) : (
                <Search size={25} />
              )}
            </div>
            <h3>
              {servers.length === 0
                ? owner ? 'No servers configured' : 'No servers assigned'
                : 'No matching servers'}
            </h3>
            <p>
              {servers.length === 0
                ? owner ? 'Choose an existing Minecraft server folder to add it to DOAL.' : 'Ask the owner to assign a server to your account.'
                : 'Try another search term.'}
            </p>
            {owner && servers.length === 0 && (
              <button
                className="primary-button"
                onClick={() => onAdd(false)}
                disabled={adding}
              >
                <FolderOpen size={16} /> Add existing server
              </button>
            )}
          </div>
        ) : (
          <div className="server-list">
            {filteredServers.map((server) => (
              <ServerRow
                key={server.id}
                server={server}
                onClick={() => onOpenServer(server)}
              />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function ServerWorkspace({
  server,
  account,
  onUpdate,
  activeTab,
  onTabChange,
  onBack,
}: {
  server: ManagedServer;
  account: Account;
  onUpdate: (server: ManagedServer | null) => void;
  activeTab: ServerTab;
  onTabChange: (tab: ServerTab) => void;
  onBack: () => void;
}) {
  const owner = account.role === 'owner';
  const permitted = (permission: string) => hasAccess(account, server.id, permission);
  const [detection, setDetection] = useState<ServerDetection | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [runtimeStatus, setRuntimeStatus] = useState<ServerRuntimeStatus>({
    serverId: server.id,
    state: 'stopped',
    uptimeSeconds: 0,
    exitCode: null,
    error: null,
  });
  const [logRevision, setLogRevision] = useState(0);
  const logSequence = useRef(0);
  const logBuffer = useRef({rows: [] as ServerConsoleEvent[], chars: 0});
  // Snapshot once per render. Paused views retain their immutable copy.
  const consoleOutput = useMemo(() => logBuffer.current.rows.slice(), [logRevision]);
  function clearConsole() {
    logBuffer.current = {rows: [], chars: 0};
    setLogRevision(++logSequence.current);
  }
  const [serverName, setServerName] = useState(server.name);
  async function manageServer(action: 'rename' | 'reconnect' | 'remove') {
    if (
      action === 'remove' &&
      !window.confirm(
        'Remove ' + server.name + ' from DOAL? All files will stay on disk.',
      )
    )
      return;
    setActionBusy(true);
    setActionError('');
    try {
      const result = await (action === 'rename'
        ? window.doal.renameServer(server.id, serverName)
        : action === 'reconnect'
          ? window.doal.reconnectServer(server.id)
          : window.doal.removeServer(server.id));
      if (result.cancelled) return;
      if (!result.ok) throw Error(result.error);
      if (action === 'remove') onUpdate(null);
      else if (result.server) {
        setServerName(result.server.name);
        onUpdate(result.server);
        await scanServer();
      }
    } catch (error) {
      setActionError(String(error));
    } finally {
      setActionBusy(false);
    }
  }
  const [retryLimit, setRetryLimit] = useState(0);
  const [retryDelay, setRetryDelay] = useState(30);
  const [javaPath, setJavaPath] = useState('');
  const [jvmArgs, setJvmArgs] = useState('');
  const [launchReady, setLaunchReady] = useState(false);
  const [launchNote, setLaunchNote] = useState('');
  useEffect(() => {
    if (!owner) return;
    let active = true;
    window.doal
      .getLaunchSettings(server.id)
      .then((saved) => {
        if (!active) return;
        setJavaPath(saved.javaPath);
        setJvmArgs(saved.jvmArgs);
        setRetryLimit(saved.retryLimit ?? 0);
        setRetryDelay(saved.retryDelay ?? 30);
        setMinMemory(saved.minMemoryGb);
        setMaxMemory(saved.maxMemoryGb);
        setLaunchReady(true);
      })
      .catch((error) => {
        if (active) setActionError(String(error));
      });
    return () => {
      active = false;
    };
  }, [server.id]);
  async function configureLaunch(mode: 'save' | 'browse' | 'reset') {
    setActionBusy(true);
    setLaunchNote('');
    try {
      const saved =
        mode === 'save'
          ? await window.doal.saveLaunchSettings(server.id, {
              minMemoryGb: minMemory,
              maxMemoryGb: maxMemory,
              jvmArgs,
              retryLimit,
              retryDelay,
            })
          : await window.doal.chooseJava(server.id, mode === 'reset');
      setJavaPath(saved.javaPath);
      const probe = await window.doal.getJavaDiagnostics(server.id);
      setLaunchNote(
        (mode === 'save' ? 'Settings saved. ' : '') +
          (probe.version
            ? 'Java ' + probe.version
            : (probe.error ?? 'Java unavailable')),
      );
      await scanServer();
    } catch (error) {
      setLaunchNote(String(error));
    } finally {
      setActionBusy(false);
    }
  }
  const [minMemory, setMinMemory] = useState(1);
  const [maxMemory, setMaxMemory] = useState(2);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    let active = true;

    window.doal
      .getServerStatus(server.id)
      .then((status) => {
        if (active) setRuntimeStatus(status);
      })
      .catch(() => {
        if (active) setActionError('Could not retrieve server status.');
      });

    const unsubscribeOutput = window.doal.onServerOutput((data) => {
      if (data.serverId !== server.id) return;
      const buffer = logBuffer.current;
      const entry = { ...data, logId: ++logSequence.current, text: data.text.slice(-65536) };
      buffer.rows.push(entry);
      buffer.chars += entry.text.length;
      while (buffer.rows.length > 1200 || buffer.chars > 1048576) {
        buffer.chars -= buffer.rows.shift()!.text.length;
      }
      setLogRevision(entry.logId);
    });

    const unsubscribeStatus = window.doal.onServerStatusChanged((data) => {
      if (data.serverId === server.id) setRuntimeStatus(data);
    });

    return () => {
      active = false;
      unsubscribeOutput();
      unsubscribeStatus();
    };
  }, [server.id]);

  async function handleStart() {
    if (minMemory > maxMemory) {
      setActionError('Minimum memory cannot exceed maximum memory.');
      return;
    }
    setActionError('');

    setActionBusy(true);

    try {
      const result = await window.doal.startServer(server.id, {
        minMemoryGb: minMemory,
        maxMemoryGb: maxMemory,
        jvmArgs,
        retryLimit,
        retryDelay,
      });

      if (!result.ok) setActionError(result.error ?? 'Could not start server.');
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not start server.',
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function handleStop() {
    setActionError('');

    setActionBusy(true);

    try {
      const result = await window.doal.stopServer(server.id);
      if (!result.ok) setActionError(result.error ?? 'Could not stop server.');
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not stop server.',
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRestart() {
    if (minMemory > maxMemory) {
      setActionError('Minimum memory cannot exceed maximum memory.');
      return;
    }
    setActionError('');

    setActionBusy(true);

    try {
      const result = await window.doal.restartServer(server.id, {
        minMemoryGb: minMemory,
        maxMemoryGb: maxMemory,
        jvmArgs,
        retryLimit,
        retryDelay,
      });

      if (!result.ok)
        setActionError(result.error ?? 'Could not restart server.');
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not restart server.',
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function scanServer() {
    setScanning(true);
    setScanError('');

    try {
      const result = await window.doal.detectServer(server.id);
      setDetection(result);
    } catch {
      setScanError('Could not scan this server folder.');
    } finally {
      setScanning(false);
    }
  }

  useEffect(() => {
    let active = true;

    setDetection(null);
    setScanError('');
    setScanning(true);

    window.doal
      .detectServer(server.id)
      .then((result) => {
        if (active) setDetection(result);
      })
      .catch(() => {
        if (active) setScanError('Could not scan this server folder.');
      })
      .finally(() => {
        if (active) setScanning(false);
      });

    return () => {
      active = false;
    };
  }, [server.id]);

  if (!owner) {
    const running = runtimeStatus.state === 'running' || runtimeStatus.state === 'starting';
    const tabs = ([['Console', 'console-read'], ['Players', 'players'], ['Worlds', 'worlds'], ['Backups', 'backups'], ['Software','software-read'], ['Mods & Plugins','repository-read'], ['Automation','monitor-read']] as const)
      .filter(([, permission]) => permitted(permission));
    return <>
      <div className="page-heading"><div><button className="secondary-button" onClick={onBack}><ArrowLeft size={16} /> Back</button>
        <h1>{server.name}</h1><p>{runtimeStatus.state}</p></div>
        <div className="server-controls">
          {permitted('start') && <button className="primary-button" disabled={actionBusy || running} onClick={handleStart}>Start</button>}
          {permitted('stop') && <button className="secondary-button" disabled={actionBusy || !running} onClick={handleStop}>Stop</button>}
          {permitted('restart') && <button className="secondary-button" disabled={actionBusy || !running} onClick={handleRestart}>Restart</button>}
        </div>
      </div>
      {actionError && <p className="error-message" role="alert">{actionError}</p>}
      <nav className="account-tabs" aria-label="Server sections">{tabs.map(([tab]) =>
        <button key={tab} className="secondary-button" aria-pressed={tab === activeTab} onClick={() => onTabChange(tab)}>{tab}</button>)}</nav>
      {activeTab === 'Console' && permitted('console-read') && <ConsoleTools id={server.id} live={runtimeStatus.state === 'running'}
        entries={consoleOutput} clear={clearConsole} readOnly={!permitted('console-write')} />}
      {activeTab === 'Players' && permitted('players') && <PlayersPanel serverId={server.id} running={running} access={permitted} />}
      {activeTab === 'Worlds' && permitted('worlds') && <WorldsPanel serverId={server.id} running={running} owner={false} access={permitted} canBackup={permitted("backups")} />}
      {activeTab === 'Software' && permitted('software-read') && <SoftwareReadOnly id={server.id}/> }
      {activeTab === 'Mods & Plugins' && permitted('repository-read') && <RepositoryPanel serverId={server.id} running={running} readOnly onInstalled={async()=>{}}/>}
      {activeTab === 'Backups' && permitted('backups') && <BackupsPanel serverId={server.id} running={running} canRestore={permitted("restore")} canRetain={permitted("backup-retain")} owner={false} />}
      {activeTab==='Automation'&&permitted('monitor-read')&&<Automation key={server.id} id={server.id} owner={false} monitorAllowed/>}
    </>;
  }
  return (
    <>
      <div className="server-workspace-heading">
        <button className="secondary-button" onClick={onBack}>
          <ArrowLeft size={16} /> Back
        </button>

        <div className="server-title-row">
          <div className="server-large-icon">
            <Server size={25} />
          </div>
          <div>
            <div className="eyebrow">SERVER MANAGEMENT</div>
            <h1>{server.name}</h1>
            <p>{server.path}</p>
          </div>
        </div>

        <div className="server-workspace-status">
          <span className={`server-status runtime-${runtimeStatus.state}`}>
            {runtimeStatus.state === 'running'
              ? 'Running'
              : runtimeStatus.state === 'starting'
                ? 'Starting'
                : runtimeStatus.state === 'error'
                  ? 'Error'
                  : 'Stopped'}
          </span>
          <div className="server-controls">
            <button
              className="primary-button"
              onClick={handleStart}
              disabled={
                !launchReady ||
                actionBusy ||
                runtimeStatus.state === 'running' ||
                runtimeStatus.state === 'starting'
              }
            >
              <Play size={15} /> Start
            </button>
            <button
              className="secondary-button"
              onClick={handleStop}
              disabled={
                actionBusy ||
                (runtimeStatus.state !== 'running' &&
                  runtimeStatus.state !== 'starting')
              }
            >
              <Square size={14} /> Stop
            </button>
            {runtimeStatus.state === 'running' && (
              <button
                className="secondary-button"
                disabled={actionBusy}
                onClick={async () => {
                  try {
                    const result = await window.doal.forceStop(server.id);
                    if (!result.ok)
                      setActionError(result.error ?? 'Could not stop server.');
                  } catch (error) {
                    setActionError(String(error));
                  }
                }}
              >
                Force stop
              </button>
            )}
            <button
              className="secondary-button"
              onClick={handleRestart}
              disabled={
                !launchReady ||
                actionBusy ||
                (runtimeStatus.state !== 'running' &&
                  runtimeStatus.state !== 'starting')
              }
              title="Restart using the selected memory settings"
            >
              <RefreshCw size={14} /> Restart
            </button>
          </div>
        </div>
      </div>

      <div
        className={
          activeTab === 'Players'
            ? 'server-management-layout player-workspace-layout'
            : 'server-management-layout'
        }
      >
        {activeTab !== 'Players' && (
          <nav className="server-management-tabs" aria-label="Server sections">
            {serverTabs.map((tab) => (
              <button
                key={tab.name} title={tab.name} aria-label={tab.name} aria-current={activeTab === tab.name ? 'page' : undefined}
                className={
                  activeTab === tab.name
                    ? 'server-management-tab active'
                    : 'server-management-tab'
                }
                onClick={() => onTabChange(tab.name)}
              >
                {tab.icon}
                <span>{tab.name}</span>
              </button>
            ))}
          </nav>
        )}

        <section className="panel server-management-panel">
          {activeTab === 'Permissions' && <ServerPermissions key={server.id} serverId={server.id} />}
          {activeTab === 'Console' && (
            <>
              <div className="panel-heading">
                <div>
                  <h2>Server console</h2>
                  <p>View server output and send commands.</p>
                </div>
                <span
                  className={`server-status runtime-${runtimeStatus.state}`}
                >
                  {runtimeStatus.state}
                </span>
              </div>

              <div className="detection-section">
                <div className="detection-heading">
                  <div>
                    <h3>Server information</h3>
                    <p>Automatically detected from this server folder.</p>
                  </div>
                  <button
                    className="secondary-button"
                    onClick={scanServer}
                    disabled={scanning}
                  >
                    <RefreshCw size={14} className={scanning ? 'spin' : ''} />
                    {scanning ? 'Scanning...' : 'Scan server'}
                  </button>
                </div>

                {scanError && (
                  <div className="detection-error">
                    <AlertCircle size={15} />
                    {scanError}
                  </div>
                )}

                {scanning && !detection && (
                  <div className="simple-empty">Scanning server folder...</div>
                )}

                {detection && (
                  <>
                    <div className="detection-grid">
                      <DetectionCard
                        label="Server software"
                        value={detection.software}
                      />
                      <DetectionCard
                        label="Minecraft version"
                        value={detection.minecraftVersion ?? 'Unknown'}
                      />
                      <DetectionCard
                        label="Java"
                        value={
                          detection.javaInstalled
                            ? `Installed (${detection.javaVersion ?? 'version unknown'})`
                            : 'Not detected'
                        }
                      />
                      <DetectionCard
                        label="server.properties"
                        value={
                          detection.hasServerProperties ? 'Found' : 'Not found'
                        }
                      />
                      <DetectionCard
                        label="eula.txt"
                        value={detection.hasEula ? 'Found' : 'Not found'}
                      />
                    </div>

                    <div className="detection-files">
                      <h4>
                        <FileText size={15} /> Server JAR files
                      </h4>
                      {detection.jarFiles.length > 0 ? (
                        detection.jarFiles.map((file) => (
                          <div className="detection-file" key={file}>
                            {file}
                          </div>
                        ))
                      ) : (
                        <p>No JAR files found in the root folder.</p>
                      )}
                    </div>

                    {detection.notes.length > 0 && (
                      <div className="detection-notes">
                        {detection.notes.map((note, index) => (
                          <div key={index}>
                            <AlertCircle size={14} />
                            {note}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              {actionError && (
                <div className="detection-error">
                  <AlertCircle size={15} />
                  {actionError}
                  <button
                    className="console-dismiss"
                    onClick={() => setActionError('')}
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {runtimeStatus.error && (
                <p role="status">{runtimeStatus.error}</p>
              )}
              <details className="launch-settings">
                <summary>
                  Launch settings &middot; {javaPath || 'Default Java'} &middot;{' '}
                  {minMemory}&ndash;{maxMemory} GB
                </summary>
                <div className="companion">
                  <div className="companion-row">
                    <button
                      disabled={actionBusy || !launchReady}
                      onClick={() => configureLaunch('browse')}
                    >
                      Choose java.exe
                    </button>
                    <button
                      disabled={!javaPath || actionBusy}
                      onClick={() => configureLaunch('reset')}
                    >
                      Use system Java
                    </button>
                    <label>
                      Preset{' '}
                      <select
                        disabled={actionBusy || !launchReady}
                        value=""
                        onChange={(event) => {
                          const [min, max] = event.target.value
                            .split(',')
                            .map(Number);
                          setMinMemory(min);
                          setMaxMemory(max);
                        }}
                      >
                        <option value="" disabled>
                          Memory preset
                        </option>
                        <option value="1,2">Small &middot; 1&ndash;2 GB</option>
                        <option value="2,4">
                          Medium &middot; 2&ndash;4 GB
                        </option>
                        <option value="4,8">Large &middot; 4&ndash;8 GB</option>
                      </select>
                    </label>
                  </div>
                  <input
                    aria-label="JVM options"
                    disabled={!launchReady || actionBusy}
                    value={jvmArgs}
                    maxLength={512}
                    onChange={(e) => setJvmArgs(e.target.value)}
                    placeholder="Optional JVM flags, e.g. -XX:+UseG1GC -XX:MaxGCPauseMillis=200"
                  />
                  <p>
                    Use -XX:+ or -XX:- with UseG1GC, UseParallelGC, UseSerialGC,
                    AlwaysPreTouch, DisableExplicitGC or UseStringDeduplication.
                    Numeric flags include MaxGCPauseMillis, ParallelGCThreads,
                    ConcGCThreads and ActiveProcessorCount.
                  </p>
                </div>
                <div className="companion">
                  <div className="companion-row">
                    <label>
                      Crash retries{' '}
                      <select
                        aria-label="Crash retries"
                        disabled={actionBusy || !launchReady}
                        value={retryLimit}
                        onChange={(e) => {
                          setRetryLimit(Number(e.target.value));
                          if (!Number(e.target.value)) setRetryDelay(30);
                        }}
                      >
                        <option value="0">Off</option>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option value={n} key={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    {retryLimit > 0 && (
                      <label>
                        Delay in seconds{' '}
                        <input
                          type="number"
                          aria-label="Retry delay"
                          min={5}
                          max={600}
                          disabled={actionBusy}
                          value={retryDelay}
                          onChange={(e) =>
                            setRetryDelay(Number(e.target.value))
                          }
                        />
                      </label>
                    )}
                  </div>
                  <p>
                    Each manual start or restart resets the retry count. Stop
                    cancels a pending restart.
                  </p>
                </div>
                <div className="runtime-settings">
                  <div>
                    <h3>Java memory allocation</h3>
                    <p>
                      Memory settings used the next time this server starts.
                    </p>
                  </div>
                  <label>
                    Minimum
                    <select
                      value={minMemory}
                      onChange={(event) =>
                        setMinMemory(Number(event.target.value))
                      }
                      disabled={!launchReady || actionBusy}
                    >
                      {Array.from({ length: 64 }, (_, i) => i + 1).map(
                        (value) => (
                          <option key={value} value={value}>
                            {value} GB
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  <label>
                    Maximum
                    <select
                      value={maxMemory}
                      onChange={(event) =>
                        setMaxMemory(Number(event.target.value))
                      }
                      disabled={!launchReady || actionBusy}
                    >
                      {Array.from({ length: 64 }, (_, i) => i + 1).map(
                        (value) => (
                          <option key={value} value={value}>
                            {value} GB
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                </div>

                <button
                  className="secondary-button"
                  disabled={!launchReady || actionBusy || minMemory > maxMemory}
                  onClick={() => configureLaunch('save')}
                >
                  Save launch settings
                </button>
                <span role="status">{launchNote}</span>
              </details>
              {minMemory > maxMemory && (
                <div className="detection-error">
                  Minimum memory cannot exceed maximum memory.
                </div>
              )}

              <Diagnostics id={server.id} status={runtimeStatus} />
              <ConsoleTools
                id={server.id}
                entries={consoleOutput}
                live={runtimeStatus.state === 'running'}
                clear={clearConsole}
              />
            </>
          )}

          {activeTab === 'Players' && (
            <PlayersPanel
              serverId={server.id}
              running={
                runtimeStatus.state === 'running' ||
                runtimeStatus.state === 'starting'
              }
            />
          )}
          {activeTab === 'Worlds' && (
            <WorldsPanel
              serverId={server.id}
              running={
                runtimeStatus.state === 'running' ||
                runtimeStatus.state === 'starting'
              }
            />
          )}
          {activeTab === 'Backups' && (
            <BackupsPanel
              serverId={server.id}
              running={
                runtimeStatus.state === 'running' ||
                runtimeStatus.state === 'starting'
              }
            />
          )}
          {activeTab==='Files'&&<FileManager serverId={server.id} running={actionBusy||['starting','running'].includes(runtimeStatus.state)}/>}
          {activeTab==='Automation'&&<Automation key={server.id} id={server.id} owner={owner} monitorAllowed={permitted('monitor-read')}/>}
          {activeTab === 'Software' && (
            <SoftwarePanel
              id={server.id}
              locked={
                actionBusy ||
                ['starting', 'running'].includes(runtimeStatus.state)
              }
              onChange={() => void scanServer()}
            />
          )}
          {activeTab === 'Companion' && (
            <CompanionPanel
              key={server.id}
              serverId={server.id}
              running={
                actionBusy ||
                ['starting', 'running'].includes(runtimeStatus.state)
              }
            />
          )}
          {activeTab === 'Mods & Plugins' && (
            <FilesPanel
              serverId={server.id}
              running={
                runtimeStatus.state === 'running' ||
                runtimeStatus.state === 'starting'
              }
            />
          )}
          {activeTab === 'Settings' && (
            <div className="companion">
              <h3>Server registration</h3>
              <p>{server.path}</p>
              <fieldset
                className="companion-row"
                disabled={
                  actionBusy ||
                  ['running', 'starting'].includes(runtimeStatus.state)
                }
              >
                <input
                  aria-label="Server name"
                  maxLength={64}
                  value={serverName}
                  onChange={(e) => setServerName(e.target.value)}
                />
                <button
                  disabled={
                    !serverName.trim() || serverName.trim() === server.name
                  }
                  onClick={() => manageServer('rename')}
                >
                  Rename
                </button>
                <button onClick={() => manageServer('reconnect')}>
                  Locate moved folder
                </button>
                <button onClick={() => manageServer('remove')}>
                  Remove from DOAL
                </button>
              </fieldset>
              {actionError && <div role="alert">{actionError}</div>}
            </div>
          )}
          {activeTab === 'Settings' && (
            <ServerPropertiesPanel
              key={server.path}
              serverId={server.id}
              running={
                runtimeStatus.state === 'running' ||
                runtimeStatus.state === 'starting'
              }
            />
          )}
        </section>
      </div>
    </>
  );
}

function FeaturePanelMessage({
  message,
  error = false,
}: {
  message: string;
  error?: boolean;
}) {
  if (!message) return null;
  return (
    <div
      style={{
        padding: '11px 14px',
        marginTop: 14,
        borderRadius: 8,
        background: error ? 'rgba(239,68,68,.10)' : 'rgba(34,197,94,.10)',
        color: error ? '#f87171' : '#4ade80',
        fontSize: 13,
      }}
    >
      {message}
    </div>
  );
}

function FeaturePanelHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 16,
        flexWrap: 'wrap',
        marginBottom: 20,
      }}
    >
      <div>
        <h2 style={{ margin: 0, fontSize: 20 }}>{title}</h2>
        <p style={{ margin: '6px 0 0', opacity: 0.65, fontSize: 13 }}>
          {description}
        </p>
      </div>
      {action}
    </div>
  );
}

function FeaturePanelCard({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        border: '1px solid var(--border, rgba(255,255,255,.09))',
        background: 'var(--panel, rgba(255,255,255,.025))',
        borderRadius: 10,
        padding: 16,
        marginBottom: 12,
      }}
    >
      {children}
    </div>
  );
}

function WorldsPanel({
  serverId,
  running,
  owner = true,
  access = () => false,
  canBackup = true,
}: {
  serverId: string;
  running: boolean;
  owner?: boolean;
  access?: (permission:string)=>boolean;
  canBackup?: boolean;
}) {
  const [worlds,setWorlds]=useState<Awaited<ReturnType<Window['doal']['getWorldDetails']>>['worlds']>([]);
  const [worldName,setWorldName]=useState('')
  const [seed,setSeed]=useState('')
  async function operate(action:()=>Promise<{ok:boolean;error?:string;cancelled?:boolean}>,note:string){
   setBusy(true)
   try{
    const result=await action()
    if(result.cancelled)return
    if(!result.ok)throw Error(result.error)
    setWorldName('');await refresh();setError(false);setMessage(note)
   }catch(e){setError(true);setMessage(String(e))}
   finally{setBusy(false)}
  }
  const [activeWorld, setActiveWorld] = useState('');
  const [selectedWorld, setSelectedWorld] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  async function refresh() {
    setLoading(true);
    setMessage('');
    try {
      const details=await window.doal.getWorldDetails(serverId)
      if(!details.ok)throw Error(details.error)
      const result={worlds:details.worlds,activeWorld:details.worlds.find(world=>world.active)?.name}
      setWorlds(result.worlds ?? []);
      setActiveWorld(result.activeWorld ?? '');
      setSelectedWorld(result.activeWorld ?? '');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not load worlds.');
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, [serverId]);

  async function switchWorld() {
    if (!selectedWorld || selectedWorld === activeWorld || running) return;
    if (!window.confirm(`Switch the server world to "${selectedWorld}"?`))
      return;

    setBusy(true);
    setMessage('');
    try {
      const result = await window.doal.switchWorld(serverId, selectedWorld);
      if (!result.ok)
        throw new Error(result.error ?? 'Could not switch worlds.');
      setMessage('World selection saved. Start the server to load it.');
      setError(false);
      await refresh();
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : 'Could not switch worlds.',
      );
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <FeaturePanelHeader
        title="World management"
        description="View the worlds detected in this server folder and choose the world used at next startup."
        action={
          <button
            className="secondary-button"
            onClick={() => void refresh()}
            disabled={loading || busy}
          >
            {' '}
            <RefreshCw size={15} /> Refresh{' '}
          </button>
        }
      />
      <div className="companion storage-meta">{(owner || access("world-import") || access("world-duplicate") || access("world-rename")) && <div className="companion-row">
       <input aria-label="New world name" placeholder="Import or duplicate as" value={worldName} onChange={e=>setWorldName(e.target.value)} />
       {(owner||access("world-import")) && <button disabled={running||busy} onClick={()=>operate(()=>window.doal.importWorld(serverId,worldName),'Imported world.')}>Import world</button>}
      </div>}<p>Switching creates a full safety backup. World backups include only the selected folder.</p></div>
      {owner&&<FeaturePanelCard><h3>Configure a new world</h3><p>Only a new, unused folder name can be selected here. Existing world seeds are never rewritten. The server will generate the world on its next start.</p><div className="companion-row"><input aria-label="New world seed" placeholder="Seed (blank for random)" value={seed} onChange={e=>setSeed(e.target.value)} maxLength={128}/><button disabled={running||busy||!worldName.trim()} onClick={()=>{if(window.confirm('Configure '+worldName+' as the next startup world?'))void operate(()=>window.doal.configureWorldSeed(serverId,worldName,seed),'New world configured.')}}>Configure using world name above</button></div></FeaturePanelCard>}
      {loading ? (
        <p>Loading worlds...</p>
      ) : worlds.length === 0 ? (
        <FeaturePanelCard>
          <p>
            No world folders were detected. A world usually appears here after
            the server has generated or loaded it.
          </p>
        </FeaturePanelCard>
      ) : (
        <>
          {worlds.map((world) => (
            <FeaturePanelCard key={world.name}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <div>
                  <strong>{world.name}</strong>
                  <div className="companion storage-meta">
                    <span>{sizeLabel(world.sizeBytes)} {world.hasNether?' / Nether':''} {world.hasEnd?' / End':''}</span>{world.modifiedAt&&<small>Level data updated {new Date(world.modifiedAt).toLocaleString()}</small>}{world.metadata&&<div><span>Seed: {world.metadata.seed??'Unavailable'}</span>{world.metadata.version&&<span> · Version: {world.metadata.version}</span>}{world.metadata.levelName&&<span> · {world.metadata.levelName}</span>}{world.metadata.lastPlayed&&<small> · Last played {new Date(world.metadata.lastPlayed).toLocaleString()}</small>}{world.metadata.hardcore&&<span> · Hardcore</span>}</div>}
                    <div className="companion-row">
                     {(owner||access("world-export")) && <button disabled={running||busy} onClick={()=>operate(()=>window.doal.exportWorld(serverId,world.name),'Exported '+world.name)}>Export</button>}
                     {(owner||access("world-duplicate")) && <button disabled={running||busy||!worldName.trim()} onClick={()=>operate(()=>window.doal.duplicateWorld(serverId,world.name,worldName),'Duplicated world.')}>Duplicate</button>}
                     {(owner||access("world-rename")) && !world.active && <button disabled={running||busy||!worldName.trim()} onClick={()=>operate(()=>window.doal.renameWorld(serverId,world.name,worldName),'Renamed world.')}>Rename</button>}
                     {canBackup && <button disabled={running||busy} onClick={()=>operate(()=>window.doal.createBackup(serverId,{world:world.name,name:'World / '+world.name}),'World backup created.')}>Back up world</button>}
                     {!world.active&&<button disabled={running||busy} onClick={()=>{if(window.confirm('Archive '+world.name+' in .doal-recovery?'))void operate(()=>window.doal.deleteWorld(serverId,world.name),'World archived.')}}>Archive</button>}
                    </div>
                  </div>
                  {world.name === activeWorld && (
                    <div
                      style={{ color: '#4ade80', fontSize: 12, marginTop: 5 }}
                    >
                      Currently selected
                    </div>
                  )}
                </div>
                {world.name === activeWorld && (
                  <span style={{ fontSize: 12, opacity: 0.65 }}>Active</span>
                )}
              </div>
            </FeaturePanelCard>
          ))}
          <FeaturePanelCard>
            <label style={{ display: 'block', marginBottom: 9, fontSize: 13 }}>
              World to use on next startup
            </label>
            <select
              value={selectedWorld}
              onChange={(event) => setSelectedWorld(event.target.value)}
              disabled={running || busy}
              style={{
                width: '100%',
                padding: 10,
                borderRadius: 7,
                marginBottom: 12,
              }}
            >
              {worlds.map((world) => (
                <option key={world.name} value={world.name}>
                  {world.name}
                </option>
              ))}
            </select>
            <button
              className="primary-button"
              onClick={() => void switchWorld()}
              disabled={
                running ||
                busy ||
                !selectedWorld ||
                selectedWorld === activeWorld
              }
            >
              {busy ? 'Switching...' : 'Set active world'}
            </button>
            {running && (
              <p style={{ fontSize: 12, opacity: 0.65 }}>
                Stop the server before switching worlds.
              </p>
            )}
          </FeaturePanelCard>
        </>
      )}
      <FeaturePanelMessage message={message} error={error} />
    </div>
  );
}

function BackupsPanel({
  serverId,
  running,
  canRestore = true,
  canRetain = true,
  owner = true,
}: {
  serverId: string;
  running: boolean;
  canRestore?: boolean;
  canRetain?: boolean;
  owner?: boolean;
}) {
  const [keep,setKeep]=useState('5')
  const [archiveLocation,setArchiveLocation]=useState('');
  const [compressedOnly,setCompressedOnly]=useState(false);
  useEffect(()=>{if(owner)void window.doal.backupArchiveLocation(serverId).then(s=>{setArchiveLocation(s.destination);setCompressedOnly(s.compressedOnly)}).catch(e=>{setError(true);setMessage(String(e));});},[serverId,owner]);
  async function archiveSetting(mode:'choose'|'clear'|'compressed-only'|'copy'){
    setBusy(true);try{const result=await window.doal.backupArchiveSettings(serverId,mode);if(result.cancelled)return;if(!result.ok)throw Error(result.error);setArchiveLocation(result.destination??'');setCompressedOnly(result.compressedOnly===true);setError(false);setMessage('Backup archive settings saved.');}catch(e){setError(true);setMessage(String(e));}finally{setBusy(false);}
  }
  async function importArchive(){
    if(!window.confirm('Import a DOAL backup archive from a trusted source? It is verified before appearing in the backup list. Nothing is restored automatically.'))return;
    setBusy(true);try{const result=await window.doal.importBackupArchive(serverId);if(result.cancelled)return;if(!result.ok)throw Error(result.error);await refresh();setError(false);setMessage('Verified backup imported. Select Restore when ready.');}catch(e){setError(true);setMessage(String(e));}finally{setBusy(false);}
  }
  async function retain(){
   if(!window.confirm('Archive older backups, keeping '+keep+' per world and full-server scope?'))return;
   setBusy(true);try{const result=await window.doal.retainBackups(serverId,Number(keep));if(!result.ok)throw Error(result.error);await refresh();setError(false);setMessage('Archived '+result.archived+' older backups. Recovery copies remain on disk.')}catch(e){setError(true);setMessage(String(e))}finally{setBusy(false)}
  }
  const [label,setLabel]=useState('')
  const [description,setDescription]=useState('')
  const [scope,setScope]=useState('')
  const [availableWorlds,setAvailableWorlds]=useState<string[]>([])
  useEffect(()=>{
    let active=true
    setScope('');setAvailableWorlds([])
    window.doal.getWorldDetails(serverId).then(result=>{
      if(active&&result.ok)setAvailableWorlds(result.worlds.map(world=>world.name))
    }).catch(()=>{})
    return ()=>{active=false}
  },[serverId])
  async function exportCompressed(name:string){
   setBusy(true);setMessage('');try{const result=await window.doal.exportBackup(serverId,name);if(result.cancelled)return;if(!result.ok)throw Error(result.error);setError(false);setMessage('Compressed backup exported.');}catch(e){setError(true);setMessage(String(e))}finally{setBusy(false)}
  }
  async function verifyAll(){
   setBusy(true);setMessage('');let passed=0;const failed:string[]=[];
   try{for(const backup of backups){try{const result=await window.doal.verifyBackup(serverId,backup.name);if(!result.ok)throw Error(result.error);passed++;}catch{failed.push(backup.name);}}setError(failed.length>0);setMessage(`${passed}/${backups.length} backups verified.`+(failed.length?' Failed: '+failed.join(', '):''));}finally{setBusy(false)}
  }
  async function verify(name:string){
   setBusy(true)
   try{
    const result=await window.doal.verifyBackup(serverId,name)
    if(!result.ok)throw Error(result.error)
    setError(false);setMessage('Verified file counts, sizes and checksums for '+name)
   }catch(e){setError(true);setMessage(String(e))}
   finally{setBusy(false)}
  }
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      setBackups(await window.doal.getBackups(serverId));
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : 'Could not load backups.',
      );
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, [serverId]);

  async function create() {
    if (running) return;
    if (
      !window.confirm(
        scope ? `Create a backup of world ${scope}?` : 'Create a backup of the entire server folder? This can use a significant amount of disk space.',
      )
    )
      return;
    setBusy(true);
    setMessage('');
    try {
      const result = await window.doal.createBackup(serverId,{name:label,description,world:scope||undefined});
      if (!result.ok)
        throw new Error(result.error ?? 'Backup creation failed.');
      setMessage(`Backup created${result.name ? `: ${result.name}` : '.'}`+(result.compressed?` · Compressed copy: ${result.compressed}`:result.warning?` · ${result.warning}`:''));
      setError(!!result.warning);
      await refresh();
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : 'Backup creation failed.',
      );
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function restore(name: string) {
    if (running) return;
    if (
      !window.confirm(
        `Restore "${name}"? Matching top-level files and directories will be replaced after creating a recovery point.`,
      )
    )
      return;
    setBusy(true);
    setMessage('');
    try {
      const result = await window.doal.restoreBackup(serverId, name);
      if (!result.ok) throw new Error(result.error ?? 'Restore failed.');
      await refresh();setMessage(`Restore completed: ${name}`);
      setError(false);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Restore failed.');
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function remove(name: string) {
    if (running) return;
    if (!window.confirm(`Archive backup "${name}"?`)) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await window.doal.deleteBackup(serverId, name);
      if (!result.ok)
        throw new Error(result.error ?? 'Could not delete backup.');
      setMessage(`Archived backup: ${name}`);
      setError(false);
      await refresh();
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : 'Could not delete backup.',
      );
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <FeaturePanelHeader
        title="Server backups"
        description="Create and manage local copies of this server folder."
        action={
          <button
            className="primary-button"
            onClick={() => void create()}
            disabled={running || busy}
          >
            {' '}
            <Archive size={15} /> {busy ? 'Working...' : 'Create backup'}{' '}
          </button>
        }
      />
      {running && (
        <p style={{ fontSize: 13, opacity: 0.65 }}>
          Stop the server before creating, restoring, or deleting backups.
        </p>
      )}
      <button className="secondary-button" disabled={running||busy||loading||!backups.length} onClick={()=>void verifyAll()}>Verify all backups</button>{busy&&<progress aria-label="Backup operation in progress"/>}
      {owner&&<FeaturePanelCard><h3>Compressed backup library</h3><p>Choose a persistent location outside managed servers. Keep local plus compressed copies, or store new backups only as verified compressed archives. Safety snapshots remain local. Existing backups are not moved.</p><p>{archiveLocation||'Automatic archive copies disabled'}</p>{archiveLocation&&<label><input type="checkbox" checked={compressedOnly} disabled={busy||running} onChange={e=>{const checked=e.target.checked;if(!checked||window.confirm('New backups will be kept only as verified compressed archives in this location. Keep this drive connected. Continue?'))void archiveSetting(checked?'compressed-only':'copy')}}/> Compressed-only storage for new backups</label>}<div className="companion-row"><button disabled={running||busy} onClick={()=>void archiveSetting('choose')}>Choose archive location</button><button disabled={running||busy||!archiveLocation} onClick={()=>void archiveSetting('clear')}>Disable automatic copies</button><button disabled={running||busy} onClick={()=>void importArchive()}>Import compressed backup</button></div></FeaturePanelCard>}
      {canRetain && <FeaturePanelCard><div className="companion-row"><label>Keep per backup scope <input type="number" min={1} max={1000} value={keep} onChange={e=>setKeep(e.target.value)}/></label><button disabled={running||busy||!Number.isInteger(Number(keep))||Number(keep)<1||Number(keep)>1000} onClick={()=>void retain()}>Archive older backups</button></div></FeaturePanelCard>}
      {canRestore && <FeaturePanelCard>
        <p style={{ marginTop: 0, fontSize: 13, opacity: 0.7 }}>
          A restore replaces matching top-level items and preserves originals. Allow space for staging and a recovery point.
        </p>
      </FeaturePanelCard>}
      <div className="companion storage-meta"><div className="companion-row">
        <select aria-label="Backup scope" disabled={running||busy} value={scope} onChange={e=>setScope(e.target.value)}><option value="">Entire server</option>{availableWorlds.map(world=><option key={world} value={world}>{world}</option>)}</select>
        <input aria-label="Backup name" placeholder="Optional backup name" maxLength={80} value={label} onChange={e=>setLabel(e.target.value)}/>
        <input aria-label="Backup description" placeholder="Optional description" maxLength={500} value={description} onChange={e=>setDescription(e.target.value)}/>
      </div></div>
      {loading ? (
        <p>Loading backups...</p>
      ) : backups.length === 0 ? (
        <FeaturePanelCard>
          <p>No backups have been created yet.</p>
        </FeaturePanelCard>
      ) : (
        backups.map((backup) => (
          <FeaturePanelCard key={backup.name}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 14,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <strong>{backup.displayName||backup.name}</strong>
                <div className="storage-meta">{backup.description}</div>
                <div className="storage-meta">{backup.world?'World / '+backup.world:'Full server'} / {typeof backup.totalBytes==='number'?sizeLabel(backup.totalBytes)+' / '+backup.fileCount+' files':'Manifest unavailable'}{backup.compressedBytes!==undefined?' / Compressed: '+sizeLabel(backup.compressedBytes):''}</div>
                <div style={{ fontSize: 12, opacity: 0.65, marginTop: 5 }}>
                  {backup.createdAt
                    ? new Date(backup.createdAt).toLocaleString()
                    : 'Date unavailable'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  className="secondary-button"
                  disabled={running || busy}
                  onClick={()=>verify(backup.name)}>Verify</button>
                <button className="secondary-button" disabled={running||busy} onClick={()=>void exportCompressed(backup.name)}>Export .tar.gz</button>
                {canRestore && <button className="secondary-button" disabled={running||busy} onClick={() => void restore(backup.name)}
                >
                  Restore
                </button>}
                <button
                  className="secondary-button"
                  disabled={running || busy}
                  onClick={() => void remove(backup.name)}
                >
                  Archive
                </button>
              </div>
            </div>
          </FeaturePanelCard>
        ))
      )}
      <FeaturePanelMessage message={message} error={error} />
    </div>
  );
}

function playerLabel(player: Record<string, unknown>) {
  if (typeof player.name === 'string') return player.name;
  if (typeof player.uuid === 'string') return player.uuid;
  return 'Unknown player';
}

import {PlayerInsights, PlayerRecord, useDirectory} from './PlayerInsights';
function PlayersPanel({
  serverId,
  running,
  access = () => true,
}: {
  serverId: string;
  running: boolean;
  access?: (permission: string) => boolean;
}) {
  const directory=useDirectory(serverId,running);
  const [sort,order]=useState('recent');
  const [profileTab,setProfileTab]=useState('Overview');

  const [players, setPlayers] = useState<PlayerLists | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [target, setTarget] = useState('');
  useEffect(()=>setProfileTab('Overview'),[target]);
  const [destination, setDestination] = useState('');
  const [coordinates, setCoordinates] = useState('');
  const [trollText, setTrollText] = useState(
    'You have been visited by the server admin.',
  );
  const [search, setSearch] = useState('');
  const [onlineExpanded, setOnlineExpanded] = useState(true);
  const [offlineExpanded, setOfflineExpanded] = useState(true);

  async function refresh() {
    setLoading(true);
    try {
      setPlayers(await window.doal.getPlayers(serverId));
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : 'Could not load player lists.',
      );
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, [serverId]);

  const onlinePlayers = !running ? [] : directory.online?.map(p=>p.name) ?? directory.consoleNames;

  const knownPlayers = (() => {
    const entries = [
      ...(players?.whitelist ?? []),
      ...(players?.operators ?? []),
      ...(players?.bannedPlayers ?? []),
    ];

    const names = entries
      .map(playerLabel)
      .filter((name) => name !== 'Unknown player');

    const known=[...new Set([...directory.history.map(p=>p.name),...names])];
    return known;
  })();

  const onlineSet=new Set(onlinePlayers.map(name=>name.toLowerCase()))
  const offlinePlayers = knownPlayers.filter(name=>!onlineSet.has(name.toLowerCase()))
  const identifiers=new Map(directory.history.map(p=>[p.name,p.uuid]))
  for(const p of directory.online??[])identifiers.set(p.name,p.uuid)
  const query=search.trim().toLowerCase()
  const match=(name:string)=>name.toLowerCase().includes(query)||!!identifiers.get(name)?.toLowerCase().includes(query)
  const profilesByName = new Map(directory.history.map(p => [p.name.toLowerCase(), p]));
  const comparePlayers = (a: string, b: string) => {
    const pa = profilesByName.get(a.toLowerCase());
    const pb = profilesByName.get(b.toLowerCase());
    if (sort === 'playtime') return (pb?.totalPlaytimeMs ?? 0) - (pa?.totalPlaytimeMs ?? 0) || a.localeCompare(b);
    if (sort === 'recent') return (pb?.lastSeen ?? 0) - (pa?.lastSeen ?? 0) || a.localeCompare(b);
    return a.localeCompare(b);
  };
  const filteredOnline=onlinePlayers.filter(match).sort(comparePlayers)
  const filteredOffline=offlinePlayers.filter(match).sort(comparePlayers)

  async function execute(
    command: string,
    success: string,
    confirmation?: string,
  ) {
    if (!running) {
      setMessage('Start the server before using player controls.');
      setError(true);
      return;
    }

    if (confirmation && !window.confirm(confirmation)) return;

    setBusy(true);
    setMessage('');

    try {
      const result = await window.doal.sendServerCommand(serverId, command);
      if (!result.ok) throw new Error(result.error ?? 'Command failed.');
      setMessage(success);
      setError(false);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Command failed.');
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  function validTarget() {
    if (!/^[a-zA-Z0-9_]{1,16}$/.test(target.trim())) {
      setMessage('Select a player or enter a valid Minecraft username.');
      setError(true);
      return false;
    }
    return true;
  }

  async function playerCommand(
    command: string,
    success: string,
    confirmation?: string,
  ) {
    if (!validTarget()) return;
    await execute(command, success, confirmation);
  }

  async function remove(listName: string, name: string) {
    if (running) return;
    if (!window.confirm(`Remove "${name}" from ${listName}?`)) return;

    setBusy(true);
    setMessage('');

    try {
      const result = await window.doal.updatePlayerList(
        serverId,
        listName,
        'remove',
        name,
      );
      if (!result.ok)
        throw new Error(result.error ?? 'Could not update player list.');
      setMessage(`Removed ${name}.`);
      setError(false);
      await refresh();
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : 'Could not update player list.',
      );
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const sections: {
    key: string;
    title: string;
    entries: Array<Record<string, unknown>>;
  }[] = [
    { key: 'whitelist', title: 'Whitelist', entries: players?.whitelist ?? [] },
    { key: 'operators', title: 'Operators', entries: players?.operators ?? [] },
    {
      key: 'bannedPlayers',
      title: 'Banned players',
      entries: players?.bannedPlayers ?? [],
    },
  ];

  const inputStyle: React.CSSProperties = {
    width: '100%',
    minWidth: 0,
    padding: '10px 12px',
    background: 'var(--background)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
    borderRadius: 6,
    fontSize: 12,
  };

  const selectedOnline = onlinePlayers.some(
    (name) => name.toLowerCase() === target.toLowerCase(),
  );

  return (
    <div className="player-workspace">
      <aside className="player-sidebar">
        <div className="player-sidebar-heading">
          <div>
            <h2>Players</h2>
            <p>Player directory</p>
          </div>
          <button
            className="secondary-button player-refresh"
            onClick={() => {
              directory.refresh();void refresh();
              if (running)
                void execute(
                  'list',
                  'Requested an updated online player list.',
                );
            }}
            disabled={loading || busy}
            title="Refresh players"
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
        </div>

        <input
          className="player-search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Search players" placeholder="Search players..."
        />
        <select aria-label="Player order" className="player-search" value={sort} onChange={e=>order(e.target.value)}><option value="recent">Recent first</option><option value="name">Alphabetical</option><option value="playtime">Most playtime</option></select>

        <div className="player-directory-section">
          <button
            className="player-directory-heading"
            onClick={() => setOnlineExpanded((value) => !value)}
          >
            <span className="player-online-dot" />
            <span>Online Players</span>
            <span className="player-count">{filteredOnline.length}</span>
            <span>{onlineExpanded ? '-' : '+'}</span>
          </button>

          {onlineExpanded && (
            <div className="player-directory-list">
              {filteredOnline.length ? (
                filteredOnline.map((name) => (
                  <button
                    key={name}
                    className={
                      target === name
                        ? 'player-directory-item active'
                        : 'player-directory-item'
                    }
                    onClick={() => {
                      setTarget(name);
                      setMessage('');
                    }}
                  >
                    <span className="player-status-dot online" />
                    {name}
                  </button>
                ))
              ) : (
                <p className="player-directory-empty">
                  {running
                    ? 'No online players detected.'
                    : 'Start the server to see online players.'}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="player-directory-section">
          <button
            className="player-directory-heading"
            onClick={() => setOfflineExpanded((value) => !value)}
          >
            <span className="player-offline-dot" />
            <span>Offline Players</span>
            <span className="player-count">{filteredOffline.length}</span>
            <span>{offlineExpanded ? '-' : '+'}</span>
          </button>

          {offlineExpanded && (
            <div className="player-directory-list">
              {filteredOffline.length ? (
                filteredOffline.map((name) => (
                  <button
                    key={name}
                    className={
                      target === name
                        ? 'player-directory-item active'
                        : 'player-directory-item'
                    }
                    onClick={() => {
                      setTarget(name);
                      setMessage('');
                    }}
                  >
                    <span className="player-status-dot offline" />
                    {name}
                  </button>
                ))
              ) : (
                <p className="player-directory-empty">
                  {loading
                    ? 'Loading players...'
                    : 'No known offline players yet.'}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="player-sidebar-footer">
          <span
            className={
              running ? 'player-connection-dot online' : 'player-connection-dot'
            }
          />
          {running ? 'Server online' : 'Server offline'}
        </div>
      </aside>

      <main className="player-profile-area">
        {!target && <AccessPanel key={serverId} serverId={serverId} running={running} onUpdated={() => { void refresh(); directory.refresh(); }} />}
        {!target ? (
          <PlayerInsights directory={directory} select={setTarget}/>
        ) : (
          <>
            <div className="player-profile-header">
              <div className="player-avatar">
                <Users size={23} />
              </div>
              <div className="player-profile-identity">
                <h2>{target}</h2>
                <p>
                  <span
                    className={
                      selectedOnline
                        ? 'player-status-dot online'
                        : 'player-status-dot offline'
                    }
                  />
                  {selectedOnline ? 'Online now' : 'Offline'}
                </p>
              </div>
              <div className="player-profile-actions">
                <button
                  className="secondary-button"
                  onClick={() => setTarget('')}
                >
                  Back to directory
                </button>
              </div>
            </div>

            <div className="doal-profile-tabs" role="tablist" aria-label="Player details" onKeyDown={event=>{
                if(!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;
                const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]'));
                const current = tabs.indexOf(event.target as HTMLButtonElement);
                if(current<0)return;
                event.preventDefault();
                const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(current+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
                tabs[next].focus();
                tabs[next].click();
              }}>{['Overview','Inventory','Statistics','History','Notes','Access','Effects'].filter(tab => tab !== 'Inventory' || access('inventory-read')).map(tab=><button key={tab} role="tab" tabIndex={profileTab===tab?0:-1} aria-selected={profileTab===tab} onClick={()=>setProfileTab(tab)}>{tab}</button>)}</div>
            <div className="player-profile-content doal-profile-grid" data-tab={profileTab}>
              <PlayerRecord access={access} pluginVersion={directory.pluginVersion} lastSeen={directory.lastSeen} tab={profileTab} key={target} id={serverId} running={running} name={target} live={directory.online?.find(p=>p.name===target)} profile={directory.history.find(p=>p.name===target)} refresh={()=>{directory.refresh();void refresh()}}/>
              {access('console-write') && <div className="doal-utilities"><FeaturePanelCard>
                <h3>Player utilities</h3>
                <p className="player-section-description">
                  Quick actions for {target}.
                </p>
                <div className="player-action-grid">
                  <button
                    className="secondary-button"
                    disabled={busy || !running}
                    onClick={() =>
                      void playerCommand(
                        `effect give ${target.trim()} minecraft:instant_health 1 10`,
                        'Healing command sent.',
                      )
                    }
                  >
                    Heal
                  </button>
                  <button
                    className="secondary-button"
                    disabled={busy || !running}
                    onClick={() =>
                      void playerCommand(
                        `effect give ${target.trim()} minecraft:saturation 5 5`,
                        'Feeding command sent.',
                      )
                    }
                  >
                    Feed
                  </button>
                  <button
                    className="secondary-button"
                    disabled={busy || !running}
                    onClick={() =>
                      void playerCommand(
                        `effect clear ${target.trim()}`,
                        'Effect removal command sent.',
                      )
                    }
                  >
                    Clear effects
                  </button>
                  <button
                    className="secondary-button"
                    disabled={busy || !running}
                    onClick={() =>
                      void playerCommand(
                        `xp query ${target.trim()} levels`,
                        'Experience query sent.',
                      )
                    }
                  >
                    Check XP
                  </button>
                </div>

                <h4>Game mode</h4>
                <div className="player-action-grid">
                  {(
                    ['survival', 'creative', 'adventure', 'spectator'] as const
                  ).map((mode) => (
                    <button
                      key={mode}
                      className="secondary-button"
                      disabled={busy || !running}
                      onClick={() =>
                        void playerCommand(
                          `gamemode ${mode} ${target.trim()}`,
                          `Game mode change to ${mode} requested.`,
                        )
                      }
                    >
                      {mode.charAt(0).toUpperCase() + mode.slice(1)}
                    </button>
                  ))}
                </div>
              </FeaturePanelCard></div>}

              {access('console-write') && <div className="doal-teleport"><FeaturePanelCard>
                <h3>Teleport</h3>
                <p className="player-section-description">
                  Move this player to another player or location.
                </p>
                <label className="player-field-label">Destination player</label>
                <input
                  style={inputStyle}
                  value={destination}
                  onChange={(event) => setDestination(event.target.value)}
                  aria-label="Destination username" placeholder="Destination username"
                  maxLength={16}
                />
                <button
                  className="secondary-button player-field-button"
                  disabled={busy || !running}
                  onClick={() => {
                    if (!validTarget()) return;
                    if (!/^[a-zA-Z0-9_]{1,16}$/.test(destination.trim())) {
                      setMessage('Enter a valid destination username.');
                      setError(true);
                      return;
                    }
                    void execute(
                      `tp ${target.trim()} ${destination.trim()}`,
                      'Teleport command sent.',
                    );
                  }}
                >
                  Teleport to player
                </button>

                <label className="player-field-label">Coordinates</label>
                <input
                  style={inputStyle}
                  value={coordinates}
                  onChange={(event) => setCoordinates(event.target.value)}
                  aria-label="Destination coordinates" placeholder="100 64 -250"
                />
                <button
                  className="secondary-button player-field-button"
                  disabled={busy || !running}
                  onClick={() => {
                    if (!validTarget()) return;
                    const parts = coordinates.trim().split(/\s+/);
                    if (
                      parts.length !== 3 ||
                      parts.some((part) => !/^(~?-?\d+(\.\d+)?|~)$/.test(part))
                    ) {
                      setMessage('Enter three valid coordinates.');
                      setError(true);
                      return;
                    }
                    void execute(
                      `tp ${target.trim()} ${parts.join(' ')}`,
                      'Coordinate teleport command sent.',
                    );
                  }}
                >
                  Teleport to coordinates
                </button>
              </FeaturePanelCard></div>}

              {access('console-write') && <div className="doal-effects"><FeaturePanelCard>
                <h3>Visual and sound effects</h3>
                <p className="player-section-description">
                  Harmless visual and audio surprises.
                </p>
                <input
                  style={inputStyle}
                  value={trollText}
                  onChange={(event) => setTrollText(event.target.value)}
                  maxLength={100}
                  aria-label="Custom title message" placeholder="Custom title message"
                />
                <div className="player-action-grid player-troll-actions">
                  <button
                    className="secondary-button"
                    disabled={busy || !running}
                    onClick={() => {
                      if (!validTarget()) return;
                      const text = trollText.trim();
                      if (!text) {
                        setMessage('Enter a title message first.');
                        setError(true);
                        return;
                      }
                      void execute(
                        `title ${target.trim()} title ${JSON.stringify({ text, color: 'gold' })}`,
                        'Surprise title sent.',
                      );
                    }}
                  >
                    Send surprise title
                  </button>
                  <button
                    className="secondary-button"
                    disabled={busy || !running}
                    onClick={() =>
                      void playerCommand(
                        `execute at ${target.trim()} run playsound minecraft:entity.experience_orb.pickup master ${target.trim()} ~ ~ ~ 1 1`,
                        'Sound effect sent.',
                      )
                    }
                  >
                    Play surprise sound
                  </button>
                  <button
                    className="secondary-button"
                    disabled={busy || !running}
                    onClick={() =>
                      void playerCommand(
                        `execute at ${target.trim()} run particle minecraft:happy_villager ~ ~ ~ 0.5 0.8 0.5 0.1 35 force ${target.trim()}`,
                        'Particle effect sent.',
                      )
                    }
                  >
                    Confetti particles
                  </button>
                </div>
              </FeaturePanelCard></div>}

              <div className="doal-access"><FeaturePanelCard>
                <h3>Player lists and permissions</h3>
                {running && (
                  <p className="player-section-description">
                    List editing is available while the server is stopped.
                  </p>
                )}
                {loading ? (
                  <p>Loading player lists...</p>
                ) : (
                  sections.map((section) => (
                    <div key={section.key} className="player-list-section">
                      <h4>
                        {section.title} <span>({section.entries.length})</span>
                      </h4>
                      {section.entries.length === 0 ? (
                        <p className="player-directory-empty">No entries.</p>
                      ) : (
                        section.entries.map((player, index) => {
                          const name = playerLabel(player);
                          return (
                            <div
                              className="player-list-row"
                              key={`${name}-${index}`}
                            >
                              <span>{name}</span>
                              <button
                                className="secondary-button"
                                disabled={running || busy}
                                onClick={() => void remove(section.key, name)}
                              >
                                Remove
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  ))
                )}
              </FeaturePanelCard><AccessPanel key={serverId} serverId={serverId} running={running} onUpdated={() => { void refresh(); directory.refresh(); }} /></div>

              <FeaturePanelMessage message={message} error={error} />
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function FilesPanel({
  serverId,
  running,
}: {
  serverId: string;
  running: boolean;
}) {
  const [ecosystem,setEcosystem]=useState<Awaited<ReturnType<Window['doal']['scanServerEcosystem']>>>()
  const [disabled,setDisabled]=useState<{folder:string;name:string}[]>([])
  async function enable(folder:string,name:string){
    setBusy(true)
    try{
     const result=await window.doal.renameServerFileItem(serverId,folder+'/'+name,name.split('.disabled-')[0])
     if(!result.ok)throw Error(result.error)
     await refresh();setError(false);setMessage('Enabled JAR.')
    }catch(e){setError(true);setMessage(String(e))}
    finally{setBusy(false)}
  }
  const [selection,setSelection]=useState<string[]>([]);
  function toggleSelection(key:string){setSelection(old=>old.includes(key)?old.filter(x=>x!==key):[...old,key]);}
  async function bulk(enableFiles:boolean){
    if(running||busy)return;
    const items=enableFiles?disabled.filter(x=>selection.includes(x.folder+'/'+x.name)):sections.flatMap(x=>x.entries.filter(n=>selection.includes(x.key+'/'+n)).map(name=>({folder:x.key,name})));
    if(!items.length||!window.confirm(`${enableFiles?'Enable':'Disable'} ${items.length} selected JARs? Changes are applied individually.`))return;
    setBusy(true);setError(false);let count=0;
    try{for(const item of items){
      const result=enableFiles?await window.doal.renameServerFileItem(serverId,item.folder+'/'+item.name,item.name.split('.disabled-')[0]):await window.doal.removeServerFile(serverId,item.folder as 'mods'|'plugins',item.name);
      if(!result.ok)throw Error(result.error??'Operation failed');count++;
    }setMessage(`Completed ${count} JAR changes.`);}catch(e){setError(true);setMessage(`Completed ${count} of ${items.length}: ${String(e)}`);}finally{setSelection([]);await refresh();setBusy(false);}
  }
  async function archiveSelected(){
    if(running||busy)return;
    const items=disabled.filter(x=>selection.includes(x.folder+'/'+x.name));
    if(!items.length||!window.confirm(`Move ${items.length} disabled JARs to recoverable storage?`))return;
    setBusy(true);setError(false);let count=0;
    try{for(const item of items){const result=await window.doal.deleteServerFileItem(serverId,item.folder+'/'+item.name);if(!result.ok)throw Error(result.error);count++;}setMessage(`Archived ${count} JARs.`);}catch(e){setError(true);setMessage(`Archived ${count} of ${items.length}: ${String(e)}`);}finally{setSelection([]);await refresh();setBusy(false);}
  }
  const [files, setFiles] = useState<ServerFiles>({ mods: [], plugins: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      setFiles(await window.doal.getServerFiles(serverId));
      setEcosystem(await window.doal.scanServerEcosystem(serverId))
      const lists=await Promise.all(['mods','plugins'].map(async folder=>(await window.doal.browseServerFolder(serverId,folder)).entries?.filter(file=>file.type==='file'&&/\.jar\.disabled-[a-f0-9-]+$/i.test(file.name)).map(file=>({folder,name:file.name}))??[]))
      setDisabled(lists.flat())
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : 'Could not load server files.',
      );
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setSelection([]);void refresh();
  }, [serverId]);

  async function add(folder: 'mods' | 'plugins') {
    if (running) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await window.doal.addServerFiles(serverId, folder);
      if (result.cancelled) return;
      if (!result.ok) throw new Error(result.error ?? 'Could not add files.');
      setMessage(`Files added to ${folder}.`);
      setError(false);
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not add files.');
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function remove(folder: 'mods' | 'plugins', fileName: string) {
    if (running) return;
    if (!window.confirm(`Disable "${fileName}"? A renamed copy will remain in ${folder}.`)) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await window.doal.removeServerFile(
        serverId,
        folder,
        fileName,
      );
      if (!result.ok) throw new Error(result.error ?? 'Could not remove file.');
      setMessage(`Disabled ${fileName}. A renamed copy remains in the folder.`);
      setError(false);
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not remove file.');
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const sections: {
    key: 'mods' | 'plugins';
    title: string;
    entries: string[];
  }[] = [
    { key: 'mods', title: 'Mods', entries: files.mods },
    { key: 'plugins', title: 'Plugins', entries: files.plugins },
  ];

  return (
    <div>
      <FeaturePanelHeader
        title="Mods & Plugins"
        description="Manage JAR files installed in the server's mods and plugins folders."
        action={
          <button
            className="secondary-button"
            onClick={() => void refresh()}
            disabled={loading || busy}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />
      <RepositoryPanel key={serverId} serverId={serverId} running={running || busy} onInstalled={refresh} />
      <div className="companion storage-meta">
      {ecosystem?.error&&<p>{ecosystem.error}</p>}
      {ecosystem?.warnings?.map((w,i)=><p key={i}>{w}</p>)}
      {ecosystem?.items?.map(item=><details key={item.category+item.fileName}>
       <summary>{item.name} {item.version} / {sizeLabel(item.sizeBytes)}</summary>
       <p>{item.fileName} / {item.authors.join(', ')}</p><p>{item.description}</p>
       {!!item.dependencies.length&&<p>Requires {item.dependencies.join(', ')}</p>}
       {item.warnings.map((w,i)=><p key={i}>{w}</p>)}
      </details>)}
      <div className="account-actions"><button disabled={running||busy||!selection.length} onClick={()=>void bulk(true)}>Enable selected</button><button disabled={running||busy||!selection.length} onClick={()=>void bulk(false)}>Disable selected</button><button disabled={busy} onClick={()=>setSelection([])}>Clear selection</button><button disabled={running||busy||!disabled.some(x=>selection.includes(x.folder+'/'+x.name))} onClick={()=>void archiveSelected()}>Archive selected disabled JARs</button></div>
      {disabled.map(item=><div className="companion-row" key={item.folder+item.name}><label><input type="checkbox" disabled={busy} checked={selection.includes(item.folder+'/'+item.name)} onChange={()=>toggleSelection(item.folder+'/'+item.name)}/>{item.name.split('.disabled-')[0]}</label><button disabled={running||busy} onClick={()=>enable(item.folder,item.name)}>Enable</button></div>)}
      </div>
      {running && (
        <p style={{ fontSize: 13, opacity: 0.65 }}>
          Stop the server before adding or removing JAR files.
        </p>
      )}
      {loading ? (
        <p>Loading server files...</p>
      ) : (
        sections.map((section) => (
          <FeaturePanelCard key={section.key}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <h3 style={{ margin: 0, fontSize: 15 }}>
                {section.title}{' '}
                <span style={{ opacity: 0.55, fontWeight: 400 }}>
                  ({section.entries.length})
                </span>
              </h3>
              <button
                className="primary-button"
                disabled={running || busy}
                onClick={() => void add(section.key)}
              >
                {' '}
                <Plus size={15} /> Add JAR{' '}
              </button>
            </div>
            {section.entries.length === 0 ? (
              <p style={{ fontSize: 13, opacity: 0.6 }}>No JAR files found.</p>
            ) : (
              section.entries.map((fileName) => (
                <div
                  key={fileName}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    padding: '10px 0',
                    borderTop: '1px solid rgba(255,255,255,.07)',
                    marginTop: 10,
                  }}
                >
                  <label style={{ overflowWrap: 'anywhere' }}><input type="checkbox" disabled={busy} checked={selection.includes(section.key+'/'+fileName)} onChange={()=>toggleSelection(section.key+'/'+fileName)}/>{fileName}</label>
                  <button
                    className="secondary-button"
                    disabled={running || busy}
                    onClick={() => void remove(section.key, fileName)}
                  >
                    Disable
                  </button>
                </div>
              ))
            )}
          </FeaturePanelCard>
        ))
      )}
      <FeaturePanelMessage message={message} error={error} />
      <p style={{ fontSize: 12, opacity: 0.55 }}>
        Only add JAR files from sources you trust. Compatibility depends on the
        server software and Minecraft version.
      </p>
    </div>
  );
}
const serverPropertyLabels: Record<string, string> = {
  motd: 'Server message',
  gamemode: 'Game mode',
  difficulty: 'Difficulty',
  'max-players': 'Maximum players',
  'online-mode': 'Online mode',
  'server-port': 'Server port',
  'view-distance': 'View distance',
  'simulation-distance': 'Simulation distance',
  pvp: 'Player versus player',
  'spawn-protection': 'Spawn protection',
  'allow-flight': 'Allow flight',
  'white-list': 'Whitelist',
  'enforce-whitelist': 'Enforce whitelist',
  'level-name': 'World folder',
  hardcore: 'Hardcore',
  'enable-command-block': 'Command blocks',
  'level-seed':'World seed for new worlds',
  'level-type':'Generation type for new worlds',
  'generate-structures':'Generate structures',
  'resource-pack':'Resource pack URL',
  'require-resource-pack':'Require resource pack',
  'server-ip':'Bind address',
};

function ServerPropertiesPanel({
  serverId,
  running,
}: {
  serverId: string;
  running: boolean;
}) {
  const [properties, setProperties] = useState<ServerProperties | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectOptions: Record<string, string[]> = {
    gamemode: ['survival', 'creative', 'adventure', 'spectator'],
    difficulty: ['peaceful', 'easy', 'normal', 'hard'],
    'online-mode': ['true', 'false'],
    pvp: ['true', 'false'],
    'allow-flight': ['true', 'false'],
    'white-list': ['true', 'false'],
    'enforce-whitelist': ['true', 'false'],
    hardcore: ['true', 'false'],
    'enable-command-block': ['true', 'false'],
    'generate-structures':['true','false'],
    'require-resource-pack':['true','false'],
  };

  const numberLimits: Record<string, { min: number; max: number }> = {
    'max-players': { min: 1, max: 1000 },
    'server-port': { min: 1, max: 65535 },
    'view-distance': { min: 2, max: 32 },
    'simulation-distance': { min: 2, max: 32 },
    'spawn-protection': { min: 0, max: 64 },
  };

  async function loadProperties() {
    setLoading(true);
    setError('');
    setNotice('');

    try {
      const result = await window.doal.getServerProperties(serverId);
      setProperties(result);
      setValues(result.values);
    } catch {
      setError('Could not read this server configuration.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError('');
    setNotice('');
    setProperties(null);
    setValues({});

    window.doal
      .getServerProperties(serverId)
      .then((result) => {
        if (active) {
          setProperties(result);
          setValues(result.values);
        }
      })
      .catch(() => {
        if (active) setError('Could not read this server configuration.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [serverId]);

  async function saveProperties() {
    if (running || saving) return;

    setSaving(true);
    setError('');
    setNotice('');

    try {
      const changed=Object.fromEntries(Object.entries(values).filter(([key,value])=>properties?.values[key]!==value));
      if(!Object.keys(changed).length){setNotice('No changes to save.');return}
      if('level-name' in changed||'level-seed' in changed||'level-type' in changed){
        if(!window.confirm('Create a safety backup and update world settings for next start?'))return
        const backup=await window.doal.createBackup(serverId,{name:'Before changing world generation'})
        if(!backup.ok)throw Error(backup.error)
      }
      const result=await window.doal.saveServerProperties(serverId,changed);

      if (!result.ok) {
        setError(result.error ?? 'Could not save server properties.');
        return;
      }

      await loadProperties();
      setNotice('Server properties saved successfully.');
    } catch {
      setError('Could not save server properties.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="server-properties-panel">
      <div className="properties-header">
        <div>
          <h2>Server configuration</h2>
          <p>Changes apply on the next start. Choose a new level name to generate a fresh world. Existing worlds retain their seed.</p>
        </div>
        <button
          className="secondary-button"
          onClick={loadProperties}
          disabled={loading || saving}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {running && (
        <div className="properties-warning">
          Stop the server before editing its configuration. Changes require a
          restart.
        </div>
      )}

      {loading && (
        <div className="simple-empty">Reading server configuration...</div>
      )}

      {error && <div className="properties-error">{error}</div>}
      {notice && <div className="properties-success">{notice}</div>}

      {!loading && properties && !properties.exists && (
        <div className="simple-empty">
          server.properties was not found in this server folder. Start the
          server once to generate its configuration file.
        </div>
      )}

      {!loading && properties?.exists && (
        <>
          <div className="properties-editor-grid">
            {Object.entries(serverPropertyLabels).map(([key, label]) => {
              const options = selectOptions[key];
              const limits = numberLimits[key];

              return (
                <label className="properties-editor-field" key={key}>
                  <span>{label}</span>

                  {options ? (
                    <select
                      value={values[key] ?? ''}
                      onChange={(event) =>
                        setValues((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }))
                      }
                      disabled={running || saving}
                    >
                      <option value="">Not specified</option>
                      {options.map((option) => (
                        <option value={option} key={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={limits ? 'number' : 'text'}
                      value={values[key] ?? ''}
                      min={limits?.min}
                      max={limits?.max}
                      maxLength={
                        key === 'motd'
                          ? 256
                          : key === 'level-name'
                            ? 64
                            : undefined
                      }
                      placeholder="Not specified"
                      onChange={(event) =>
                        setValues((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }))
                      }
                      disabled={running || saving}
                    />
                  )}

                  {limits && (
                    <small>
                      Allowed range: {limits.min}â€“{limits.max}
                    </small>
                  )}
                </label>
              );
            })}
          </div>

          <div className="properties-editor-footer">
            <p className="properties-note">
              Only the settings shown here are editable. Comments and other
              configuration entries will be preserved.
            </p>
            <button
              className="primary-button"
              onClick={saveProperties}
              disabled={running || saving || loading}
            >
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function DetectionCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="detection-card">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
function SettingsPage() {
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">PREFERENCES</div>
          <h1>Settings</h1>
          <p>Configure your application.</p>
        </div>
      </div>
      <Appearance/>
      <DesktopSettings/>
    </>
  );
}

function SoftwareReadOnly({id}:{id:string}){
 const [jars,setJars]=useState<Awaited<ReturnType<Window['doal']['getInstalledServerJars']>>['jars']>([]);
 const [error,setError]=useState('');
 useEffect(()=>{let active=true;setJars([]);setError('');void window.doal.getInstalledServerJars(id).then(result=>{if(!active)return;if(!result.ok)throw Error(result.error);setJars(result.jars)}).catch(e=>{if(active)setError(String(e))});return()=>{active=false}},[id]);
 return <section className="companion"><h3>Installed software (read only)</h3>{error&&<p role="alert">{error}</p>}{jars.map(j=><div className="companion-row" key={j.fileName}>{j.fileName} {j.active?' — Active':''}</div>)}</section>;
}
