import {useEffect,useState} from 'react';
import {RefreshCw,Users} from 'lucide-react';
import AccessPanel from './AccessPanel';
import {FeaturePanelCard,FeaturePanelMessage} from './PanelParts';
function playerLabel(player: Record<string, unknown>) {
  if (typeof player.name === 'string') return player.name;
  if (typeof player.uuid === 'string') return player.uuid;
  return 'Unknown player';
}

import {PlayerInsights, PlayerRecord, useDirectory} from './PlayerInsights';
export default function PlayersPanel({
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
