import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Server, Settings, Users, Plus, Search, ChevronRight,
  ChevronDown, Activity, Cpu, HardDrive, UserCircle,
  LogOut, FolderOpen, ArrowLeft, Terminal, Globe,
  Archive, Puzzle, Play, Square, RefreshCw, AlertCircle, FileText
} from 'lucide-react';

type Page = 'Dashboard' | 'Servers' | 'Settings';
type ServerTab = 'Console' | 'Players' | 'Worlds' | 'Backups' | 'Mods & Plugins' | 'Settings';

const serverTabs: { name: ServerTab; icon: ReactNode }[] = [
  { name: 'Console', icon: <Terminal size={16} /> },
  { name: 'Players', icon: <Users size={16} /> },
  { name: 'Worlds', icon: <Globe size={16} /> },
  { name: 'Backups', icon: <Archive size={16} /> },
  { name: 'Mods & Plugins', icon: <Puzzle size={16} /> },
  { name: 'Settings', icon: <Settings size={16} /> },
];

export default function App() {
  const [page, setPage] = useState<Page>('Dashboard');
  const [accountOpen, setAccountOpen] = useState(false);
  const [servers, setServers] = useState<ManagedServer[]>([]);
  const [selectedServer, setSelectedServer] = useState<ManagedServer | null>(null);
  const [serverTab, setServerTab] = useState<ServerTab>('Console');
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    window.doal.getServers()
      .then(setServers)
      .catch(() => setError('Could not load your saved servers.'))
      .finally(() => setLoading(false));
  }, []);

  async function handleAddExisting() {
    setError('');
    setAdding(true);
    try {
      const result = await window.doal.addExistingServer();
      if (!result) return;
      if ('error' in result) {
        setError(result.error);
        return;
      }
      setServers(current => [...current, result.server]);
      setPage('Servers');
    } catch {
      setError('Something went wrong while adding the server.');
    } finally {
      setAdding(false);
    }
  }

  function openServer(server: ManagedServer) {
    setSelectedServer(server);
    setServerTab('Console');
  }

  return (
    <div className="app">
      <main className="main">
        <header className="top-navigation">
          <nav className="nav-tabs">
            {(['Dashboard', 'Servers', 'Settings'] as Page[]).map(item => (
              <button
                key={item}
                className={page === item && !selectedServer ? 'top-tab active' : 'top-tab'}
                onClick={() => {
                  setSelectedServer(null);
                  setPage(item);
                }}
              >
                {item}
              </button>
            ))}
          </nav>

          <div className="account-area">
            <button className="account-button" onClick={() => setAccountOpen(!accountOpen)}>
              <UserCircle size={19} />
              <span>Account</span>
              <ChevronDown size={14} />
            </button>
            {accountOpen && (
              <div className="account-menu">
                <div className="account-menu-profile">
                  <strong>Local Profile</strong>
                  <span>Administrator</span>
                </div>
                <button onClick={() => {
                  setSelectedServer(null);
                  setPage('Settings');
                  setAccountOpen(false);
                }}>
                  <Settings size={15} /> Account settings
                </button>
                <button onClick={() => setAccountOpen(false)}>
                  <LogOut size={15} /> Sign out
                </button>
              </div>
            )}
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
              server={selectedServer}
              activeTab={serverTab}
              onTabChange={setServerTab}
              onBack={() => setSelectedServer(null)}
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
                  onOpenServer={openServer}
                />
              )}
              {page === 'Servers' && (
                <Servers
                  servers={servers}
                  loading={loading}
                  adding={adding}
                  onAdd={handleAddExisting}
                  onOpenServer={openServer}
                />
              )}
              {page === 'Settings' && <SettingsPage />}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function Dashboard({
  servers, loading, adding, onAdd, onServers, onOpenServer,
}: {
  servers: ManagedServer[];
  loading: boolean;
  adding: boolean;
  onAdd: () => void;
  onServers: () => void;
  onOpenServer: (server: ManagedServer) => void;
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">OVERVIEW</div>
          <h1>Dashboard</h1>
          <p>Manage your Minecraft servers from one place.</p>
        </div>
        <button className="primary-button" onClick={onAdd} disabled={adding}>
          <Plus size={16} /> {adding ? 'Opening...' : 'Add server'}
        </button>
      </div>

      <div className="stats-grid">
        <Stat icon={<Server />} label="Total servers" value={loading ? 'â€”' : String(servers.length)} detail="Added to DOAL" />
        <Stat icon={<Activity />} label="Running servers" value="0" detail="Monitoring not connected" />
        <Stat icon={<Users />} label="Online players" value="0" detail="Across all servers" />
        <Stat icon={<Cpu />} label="System CPU" value="â€”" detail="Monitoring not connected" />
      </div>

      <section className="panel">
        <div className="panel-heading">
          <div><h2>Your servers</h2><p>Your Minecraft servers will appear here.</p></div>
          <button className="secondary-button" onClick={onServers}>View all <ChevronRight size={15} /></button>
        </div>
        {loading ? (
          <div className="simple-empty">Loading servers...</div>
        ) : servers.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><Server size={25} /></div>
            <h3>No servers yet</h3>
            <p>Add an existing Minecraft server folder to get started.</p>
            <button className="primary-button" onClick={onAdd} disabled={adding}>
              <Plus size={16} /> Add your first server
            </button>
          </div>
        ) : (
          <div className="server-list">
            {servers.slice(0, 5).map(server => (
              <ServerRow key={server.id} server={server} onClick={() => onOpenServer(server)} />
            ))}
          </div>
        )}
      </section>

      <div className="bottom-grid">
        <section className="panel">
          <div className="panel-heading"><div><h2>Recent activity</h2><p>Latest events across your servers.</p></div></div>
          <div className="simple-empty">No recent activity.</div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><h2>System resources</h2><p>Local machine overview.</p></div></div>
          <div className="resource-row"><HardDrive size={17} /><span>Storage</span><strong>Awaiting data</strong></div>
          <div className="resource-row"><Cpu size={17} /><span>Processor</span><strong>Awaiting data</strong></div>
        </section>
      </div>
    </>
  );
}

function Stat({ icon, label, value, detail }: {
  icon: ReactNode; label: string; value: string; detail: string;
}) {
  return (
    <div className="stat-card">
      <div className="stat-top">{icon}<span>{label}</span></div>
      <div className="stat-value">{value}</div>
      <div className="stat-detail">{detail}</div>
    </div>
  );
}

function ServerRow({ server, onClick }: {
  server: ManagedServer; onClick: () => void;
}) {
  return (
    <button className="server-row server-row-button" onClick={onClick}>
      <div className="server-row-icon"><Server size={19} /></div>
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
  servers, loading, adding, onAdd, onOpenServer,
}: {
  servers: ManagedServer[];
  loading: boolean;
  adding: boolean;
  onAdd: () => void;
  onOpenServer: (server: ManagedServer) => void;
}) {
  const [search, setSearch] = useState('');
  const filteredServers = servers.filter(server =>
    server.name.toLowerCase().includes(search.toLowerCase()) ||
    server.path.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <>
      <div className="page-heading">
        <div><div className="eyebrow">MANAGEMENT</div><h1>Servers</h1><p>Add, organize, and manage your Minecraft servers.</p></div>
        <button className="primary-button" onClick={onAdd} disabled={adding}>
          <Plus size={16} /> {adding ? 'Opening...' : 'Add server'}
        </button>
      </div>
      <section className="panel">
        <div className="server-toolbar">
          <div className="search-box">
            <Search size={16} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search servers..." />
          </div>
          <span className="muted">{servers.length} servers</span>
        </div>
        {loading ? (
          <div className="simple-empty">Loading servers...</div>
        ) : filteredServers.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">{servers.length === 0 ? <Server size={25} /> : <Search size={25} />}</div>
            <h3>{servers.length === 0 ? 'No servers configured' : 'No matching servers'}</h3>
            <p>{servers.length === 0 ? 'Choose an existing Minecraft server folder to add it to DOAL.' : 'Try another search term.'}</p>
            {servers.length === 0 && (
              <button className="primary-button" onClick={onAdd} disabled={adding}>
                <FolderOpen size={16} /> Add existing server
              </button>
            )}
          </div>
        ) : (
          <div className="server-list">
            {filteredServers.map(server => (
              <ServerRow key={server.id} server={server} onClick={() => onOpenServer(server)} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function ServerWorkspace({
  server, activeTab, onTabChange, onBack,
}: {
  server: ManagedServer;
  activeTab: ServerTab;
  onTabChange: (tab: ServerTab) => void;
  onBack: () => void;
}) {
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
  const [consoleOutput, setConsoleOutput] = useState<ServerConsoleEvent[]>([]);
  const [command, setCommand] = useState('');
  const [minMemory, setMinMemory] = useState(1);
  const [maxMemory, setMaxMemory] = useState(2);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const consoleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;

    window.doal.getServerStatus(server.id)
      .then(status => {
        if (active) setRuntimeStatus(status);
      })
      .catch(() => {
        if (active) setActionError('Could not retrieve server status.');
      });

    const unsubscribeOutput = window.doal.onServerOutput(data => {
      if (data.serverId !== server.id) return;

      setConsoleOutput(current =>
        [...current, data].slice(-1200)
      );
    });

    const unsubscribeStatus = window.doal.onServerStatusChanged(data => {
      if (data.serverId === server.id) setRuntimeStatus(data);
    });

    return () => {
      active = false;
      unsubscribeOutput();
      unsubscribeStatus();
    };
  }, [server.id]);

  useEffect(() => {
    if (consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [consoleOutput]);

  async function handleStart() {
    if (minMemory > maxMemory) { setActionError("Minimum memory cannot exceed maximum memory."); return; }
    setActionError('');

    try {
      const result = await window.doal.startServer(server.id, {
        minMemoryGb: minMemory,
        maxMemoryGb: maxMemory,
      });

      if (!result.ok) setActionError(result.error ?? 'Could not start server.');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not start server.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleStop() {
    if (minMemory > maxMemory) { setActionError("Minimum memory cannot exceed maximum memory."); return; }
    setActionError('');

    try {
      const result = await window.doal.stopServer(server.id);
      if (!result.ok) setActionError(result.error ?? 'Could not stop server.');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not stop server.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRestart() {
    if (minMemory > maxMemory) { setActionError("Minimum memory cannot exceed maximum memory."); return; }
    setActionError('');

    try {
      const result = await window.doal.restartServer(server.id, {
        minMemoryGb: minMemory,
        maxMemoryGb: maxMemory,
      });

      if (!result.ok) setActionError(result.error ?? 'Could not restart server.');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not restart server.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSendCommand() {
    if (!command.trim()) return;

    const submitted = command;
    setCommand('');
    setActionError('');

    try {
      const result = await window.doal.sendServerCommand(server.id, submitted);
      if (!result.ok) {
        setActionError(result.error ?? 'Could not send command.');
        setCommand(submitted);
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not send command.');
      setCommand(submitted);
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

    window.doal.detectServer(server.id)
      .then(result => {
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

  return (
    <>
      <div className="server-workspace-heading">
        <button className="secondary-button" onClick={onBack}>
          <ArrowLeft size={16} /> Back to servers
        </button>

        <div className="server-title-row">
          <div className="server-large-icon"><Server size={25} /></div>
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
              disabled={actionBusy || runtimeStatus.state === 'running' || runtimeStatus.state === 'starting'}
            >
              <Play size={15} /> Start
            </button>
            <button
              className="secondary-button"
              onClick={handleStop}
              disabled={actionBusy || (runtimeStatus.state !== 'running' && runtimeStatus.state !== 'starting')}
            >
              <Square size={14} /> Stop
            </button>
            <button
              className="secondary-button"
              onClick={handleRestart}
              disabled={actionBusy || (runtimeStatus.state !== 'running' && runtimeStatus.state !== 'starting')}
              title="Restart using the selected memory settings"
            >
              <RefreshCw size={14} /> Restart
            </button>
          </div>
        </div>
      </div>

      <div className="server-management-layout">
        <nav className="server-management-tabs">
          {serverTabs.map(tab => (
            <button
              key={tab.name}
              className={activeTab === tab.name ? 'server-management-tab active' : 'server-management-tab'}
              onClick={() => onTabChange(tab.name)}
            >
              {tab.icon}
              {tab.name}
            </button>
          ))}
        </nav>

        <section className="panel server-management-panel">
          {activeTab === 'Console' && (
            <>
              <div className="panel-heading">
                <div>
                  <h2>Server console</h2>
                  <p>View server output and send commands.</p>
                </div>
                <span className={`server-status runtime-${runtimeStatus.state}`}>{runtimeStatus.state}</span>
              </div>

              <div className="detection-section">
                <div className="detection-heading">
                  <div>
                    <h3>Server information</h3>
                    <p>Automatically detected from this server folder.</p>
                  </div>
                  <button className="secondary-button" onClick={scanServer} disabled={scanning}>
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
                      <DetectionCard label="Server software" value={detection.software} />
                      <DetectionCard label="Minecraft version" value={detection.minecraftVersion ?? 'Unknown'} />
                      <DetectionCard
                        label="Java"
                        value={detection.javaInstalled
                          ? `Installed (${detection.javaVersion ?? 'version unknown'})`
                          : 'Not detected'}
                      />
                      <DetectionCard label="server.properties" value={detection.hasServerProperties ? 'Found' : 'Not found'} />
                      <DetectionCard label="eula.txt" value={detection.hasEula ? 'Found' : 'Not found'} />
                    </div>

                    <div className="detection-files">
                      <h4><FileText size={15} /> Server JAR files</h4>
                      {detection.jarFiles.length > 0 ? (
                        detection.jarFiles.map(file => (
                          <div className="detection-file" key={file}>{file}</div>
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
                  <button className="console-dismiss" onClick={() => setActionError('')}>Dismiss</button>
                </div>
              )}

              <div className="runtime-settings">
                <div>
                  <h3>Java memory allocation</h3>
                  <p>Memory settings used the next time this server starts.</p>
                </div>
                <label>
                  Minimum
                  <select
                    value={minMemory}
                    onChange={event => setMinMemory(Number(event.target.value))}
                    disabled={runtimeStatus.state === 'running' || runtimeStatus.state === 'starting'}
                  >
                    {[1, 2, 3, 4, 6, 8, 12, 16].map(value => (
                      <option key={value} value={value}>{value} GB</option>
                    ))}
                  </select>
                </label>
                <label>
                  Maximum
                  <select
                    value={maxMemory}
                    onChange={event => setMaxMemory(Number(event.target.value))}
                    disabled={runtimeStatus.state === 'running' || runtimeStatus.state === 'starting'}
                  >
                    {[1, 2, 3, 4, 6, 8, 12, 16, 24, 32].map(value => (
                      <option key={value} value={value}>{value} GB</option>
                    ))}
                  </select>
                </label>
              </div>

              {minMemory > maxMemory && (
                <div className="detection-error">Minimum memory cannot exceed maximum memory.</div>
              )}

              <div className="console-panel">
                <div className="console-toolbar">
                  <div>
                    <Terminal size={16} />
                    <strong>Live output</strong>
                    <span>{runtimeStatus.state === 'running' ? 'Connected' : 'Not connected'}</span>
                  </div>
                  <button
                    className="secondary-button"
                    onClick={() => setConsoleOutput([])}
                  >
                    Clear console
                  </button>
                </div>

                <div className="console-output" ref={consoleRef}>
                  {consoleOutput.length === 0 ? (
                    <div className="console-empty">
                      Server output will appear here when you start the server.
                    </div>
                  ) : (
                    consoleOutput.map((entry, index) => (
                      <div
                        className={`console-line console-${entry.stream}`}
                        key={`${entry.timestamp}-${index}`}
                      >
                        <span className="console-time">
                          {new Date(entry.timestamp).toLocaleTimeString()}
                        </span>
                        <span>{entry.text}</span>
                      </div>
                    ))
                  )}
                </div>

                <div className="console-command">
                  <span>&gt;</span>
                  <input
                    value={command}
                    onChange={event => setCommand(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter') void handleSendCommand();
                    }}
                    placeholder={runtimeStatus.state === 'running' ? 'Enter a server command...' : 'Start the server to enter commands'}
                    disabled={runtimeStatus.state !== 'running'}
                  />
                  <button
                    className="primary-button"
                    onClick={handleSendCommand}
                    disabled={runtimeStatus.state !== 'running' || !command.trim()}
                  >
                    Send
                  </button>
                </div>
              </div>
            </>
          )}

          {activeTab === 'Players' && <ComingSoon icon={<Users size={27} />} title="Player management" description="Connected players, player details, and moderation tools will appear here." />}
          {activeTab === 'Worlds' && <ComingSoon icon={<Globe size={27} />} title="World management" description="View and manage this server's world folders." />}
          {activeTab === 'Backups' && <ComingSoon icon={<Archive size={27} />} title="Server backups" description="Create, browse, and restore server backups." />}
          {activeTab === 'Mods & Plugins' && <ComingSoon icon={<Puzzle size={27} />} title="Mods & Plugins" description="View and manage installed server modifications." />}
          {activeTab === 'Settings' && <ServerPropertiesPanel serverId={server.id} />}
        </section>
      </div>
    </>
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
};

function ServerPropertiesPanel({ serverId }: { serverId: string }) {
  const [properties, setProperties] = useState<ServerProperties | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadProperties() {
    setLoading(true);
    setError('');

    try {
      const result = await window.doal.getServerProperties(serverId);
      setProperties(result);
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
    setProperties(null);

    window.doal.getServerProperties(serverId)
      .then(result => {
        if (active) setProperties(result);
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

  return (
    <div className="server-properties-panel">
      <div className="properties-header">
        <div>
          <h2>Server configuration</h2>
          <p>Values currently saved in this server's server.properties file.</p>
        </div>
        <button
          className="secondary-button"
          onClick={loadProperties}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      {loading && (
        <div className="simple-empty">Reading server configuration...</div>
      )}

      {error && (
        <div className="properties-error">{error}</div>
      )}

      {!loading && properties && !properties.exists && (
        <div className="simple-empty">
          server.properties was not found in this server folder.
        </div>
      )}

      {!loading && properties?.exists && (
        <>
          <div className="properties-grid">
            {Object.entries(serverPropertyLabels).map(([key, label]) => (
              <div className="property-card" key={key}>
                <span>{label}</span>
                <strong>{properties.values[key] ?? 'Not specified'}</strong>
              </div>
            ))}
          </div>

          <p className="properties-note">
            These values are read-only for now. Changing a setting here will
            be a separate feature.
          </p>
        </>
      )}
    </div>
  );
}
function DetectionCard({ label, value }: {
  label: string;
  value: string;
}) {
  return (
    <div className="detection-card">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
function ComingSoon({ icon, title, description }: {
  icon: ReactNode; title: string; description: string;
}) {
  return (
    <div className="coming-soon">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      <span className="muted">Not implemented yet</span>
    </div>
  );
}

function SettingsPage() {
  return (
    <>
      <div className="page-heading"><div><div className="eyebrow">PREFERENCES</div><h1>Settings</h1><p>Configure your application.</p></div></div>
      <section className="panel settings-panel">
        <h2>Server storage</h2>
        <p>Choose where new Minecraft server folders should be created.</p>
        <div className="setting-path"><HardDrive size={17} /><span>Default location</span><strong>Desktop\DOAL-Servers</strong></div>
        <p className="muted">You can select a different location for each server.</p>
      </section>
    </>
  );
}
