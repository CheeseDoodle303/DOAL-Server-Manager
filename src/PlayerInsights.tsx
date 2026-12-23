import { customStat, rankedStats, travelStats, statMetrics } from './advancedStats';
import { useEffect, useState, useMemo } from 'react';
import { inventoryMode } from './companion';
import { inventoryIcon } from './inventoryIcons';
import { dailyPlayerActivity, readPlayerStatistic } from './playerAnalytics';
import './playerInsights.css';

type Live = NonNullable<DOALCompanionStatus['players']>[number];
type Metrics = Awaited<ReturnType<Window['doal']['getPlayerAnalytics']>>;
const when = (ms: number) => new Date(ms).toLocaleString();
function duration(ms: number) {
  const m = Math.floor(ms / 60000);
  return m >= 60
    ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm'
    : m
      ? m + 'm'
      : Math.floor(ms / 1000) + 's';
}
export function useDirectory(id: string, running: boolean) {
  const [consoleNames,setConsoleNames]=useState<string[]>([]);
  useEffect(()=>{
    let active=true;
    setConsoleNames([]);
    if (!running) return () => { active = false; };
    let pending = false;
    const refresh = () => {
      if (pending || document.hidden) return;
      pending = true;
      void window.doal.getServerStatus(id).then(s => {
        if (active) setConsoleNames(old => {
          const names = s.onlineNames ?? [];
          return old.length === names.length && old.every((name,i)=>name===names[i]) ? old : names;
        });
      }).catch(() => {}).finally(() => { pending = false; });
    };
    refresh();
    const timer = setInterval(refresh, 2000);
    document.addEventListener('visibilitychange', refresh);
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  },[id,running]);
  const [history, setHistory] = useState<PlayerProfile[]>([]);
  const [metrics, setMetrics] = useState<Metrics>();
  const [error, report] = useState('');
  const [revision, refresh] = useState(0);
  const [live, update] = useState<DOALCompanionStatus>();
  useEffect(() => {
    let active = true;
    update(undefined);
    const stop = window.doal.onCompanionStatusChanged((info) => {
      if (info.serverId === id) update(info);
    });
    const onEvent = window.doal.onCompanionPlayerEvent((info) => {
      if (info.serverId === id) refresh((n) => n + 1);
    });
    window.doal
      .getCompanionStatus(id)
      .then((data) => {
        if (active) update((old) => old?.serverId === id ? old : data);
      })
      .catch(() => {});
    return () => {
      active = false;
      stop();
      onEvent();
    };
  }, [id]);
  useEffect(() => {
    if (!live?.connected) return;
    const timer = setTimeout(
      () => update((old) => (old === live ? undefined : old)),
      Math.max(0, (live.lastSeen ?? 0) + 15000 - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [live]);
  useEffect(() => {
    let active = true;
    window.doal.getPlayerDirectory(id)
      .then(({players, metrics:data}) => {
        if (active) {
          setHistory(players);
          setMetrics(data);
          report('');
        }
      })
      .catch((e) => {
        if (active) report(String(e));
      });
    return () => {
      active = false;
    };
  }, [id, revision, running]);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => { if (!document.hidden) refresh((n) => n + 1); }, 15000);
    return () => clearInterval(timer);
  }, [id, running]);
  return {
    consoleNames,
    pluginVersion: live?.pluginVersion,
    lastSeen: live?.lastSeen,
    history,
    metrics,
    error,
    refresh: () => refresh((n) => n + 1),
    online: running && live?.serverId === id && live.connected ? live.players : undefined,
  };
}
export function PlayerInsights({
  directory,
  select,
}: {
  directory: ReturnType<typeof useDirectory>;
  select: (v: string) => void;
}) {
  const { history, metrics, error, refresh } = directory;
  const [search, filter] = useState('');
  const [limit, show] = useState(25);
  const [period, setPeriod] = useState(7);
  const [measure, setMeasure] = useState<'players' | 'playtimeMs'>('players');
  const data = useMemo(() => {
    const now = metrics?.generatedAt ?? Date.now();
    const sessions = history
      .flatMap((p) =>
        p.sessions.map((s) => ({
          ...s,
          name: p.name,
          player: p.uuid ?? p.name.toLowerCase(),
          durationMs: Math.max(0, (s.leftAt ?? now) - s.joinedAt),
        })),
      )
      .sort((a, b) => b.joinedAt - a.joinedAt);
    const points = sessions
      .flatMap((s) => [
        { at: s.joinedAt, n: 1 },
        { at: s.leftAt ?? now + 1, n: -1 },
      ])
      .sort((a, b) => a.at - b.at || a.n - b.n);
    let concurrent = 0,
      peak = 0;
    for (const point of points) peak = Math.max(peak, (concurrent += point.n));
    const weekStart = new Date(now);
    weekStart.setHours(0, 0, 0, 0);
    weekStart.setDate(weekStart.getDate() - 6);
    const week = weekStart.getTime();
    const priorStart = new Date(week);
    priorStart.setDate(priorStart.getDate() - 7);
    const last = new Set(
      sessions
        .filter(
          (s) => s.joinedAt < week && (s.leftAt ?? now) > priorStart.getTime(),
        )
        .map((s) => s.player),
    );
    const current = new Set(
      sessions.filter((s) => s.joinedAt <= now && (s.leftAt ?? now) > week).map((s) => s.player),
    );
    const returned = [...current].filter((name) => last.has(name)).length;
    const fresh = history.filter((p) => p.firstSeen >= week).length;
    return {
      now,
      sessions,
      peak,
      meanSessionMs: sessions.reduce((sum, session) => sum + session.durationMs, 0) / (sessions.length || 1),
      week: current.size,
      returned,
      prior: last.size,
      fresh,
    };
  }, [history, metrics?.generatedAt]);
  const days = useMemo(() => dailyPlayerActivity(data.sessions, data.now, period), [data, period]);
  const matches = useMemo(() => {
    if (!search) return data.sessions;
    const query = search.toLowerCase();
    return data.sessions.filter(session => session.name.toLowerCase().includes(query));
  }, [data.sessions, search]);
  const chartMax = Math.max(1, ...days.map(day => day[measure]));
  const shownDays = period === 7 ? days : days.filter((_, i) => i % 5 === 0 || i === days.length - 1);
  function download() {
    const { sessions, peak, week, returned, prior, fresh } = data;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ ...metrics, days, sessions, peak, week, returned, prior, fresh }, null, 2)], {
        type: 'application/json',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'player-analytics.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="companion player-insights">
      <div className="companion-row">
        <h2>Player activity</h2>
        <button onClick={refresh}>Refresh</button>
        <button disabled={!metrics} onClick={download}>
          Export JSON
        </button>
      </div>
      <p>Select someone in the directory to view their profile.</p>
      {error && <p role="alert">{error}</p>}
      {metrics && (
        <>
          <div className="player-metrics">
            {Object.entries({
              Players: history.length,
              Online:
                directory.online?.length ?? metrics.summary.activeSessions,
              'Peak online': data.peak,
              'Total time': duration(metrics.summary.totalPlaytimeMs),
              'Mean recorded session': duration(data.meanSessionMs),
              'Sessions today': metrics.summary.sessionsToday,
            }).map(([key, value]) => (
              <div key={key}>
                <strong>{value}</strong>
                {key}
              </div>
            ))}
          </div>
          <div className="companion-row">
            <h3>Daily activity</h3>
            <label>Period <select value={period} onChange={event => setPeriod(Number(event.target.value))}>
              <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option>
            </select></label>
            <label>Measure <select value={measure} onChange={event => setMeasure(event.target.value as typeof measure)}>
              <option value="players">Active players</option><option value="playtimeMs">Recorded playtime</option>
            </select></label>
          </div>
          <div className="doal-activity-chart" role="img" aria-label={"Daily " + (measure === "players" ? "active players" : "recorded playtime") + " over " + period + " days"}>
            {days.map(day => {
              const date = new Date(day.start);
              const value = measure === "players" ? day.players : duration(day.playtimeMs);
              return <div key={day.start} title={date.toLocaleDateString() + ": " + value}>
                <i style={{ height: Math.max(1, day[measure] / chartMax * 76) }} />
                {shownDays.includes(day) && <small>{date.toLocaleDateString(undefined, { month: "numeric", day: "numeric" })}</small>}
              </div>;
            })}
          </div>
          <details className="doal-activity-data"><summary>Daily figures</summary>
            <table><thead><tr><th scope="col">Date</th><th scope="col">Players</th><th scope="col">Playtime</th></tr></thead>
              <tbody>{days.map(day => <tr key={day.start}><th scope="row">{new Date(day.start).toLocaleDateString()}</th>
                <td>{day.players}</td><td>{duration(day.playtimeMs)}</td></tr>)}</tbody>
            </table>
          </details>
          <p>
            {data.week} active · {data.fresh} new · {data.returned} of{' '}
            {data.prior} prior-week players returned. Activity and peak use the
            latest 200 sessions per player.
          </p>
          <h3>Most active</h3>
          <div className="companion-row">
            {metrics.topPlayers.map((p) => (
              <button key={p.uuid ?? p.name} onClick={() => select(p.name)}>
                {p.name} · {duration(p.totalPlaytimeMs)}
              </button>
            ))}
          </div>
          <input
            type="search"
            placeholder="Search sessions"
            aria-label="Search sessions"
            value={search}
            onChange={(e) => {
              filter(e.target.value);
              show(25);
            }}
          />
          {matches.length ? (
            <>
              {matches.slice(0, limit).map((s, i) => (
                <div key={i} className="companion-row">
                  <button onClick={() => select(s.name)}>{s.name}</button>
                  {when(s.joinedAt)} → {s.leftAt ? when(s.leftAt) : 'Online'} ·{' '}
                  {duration(s.durationMs)}
                </div>
              ))}
              {matches.length > limit && (
                <button onClick={() => show(limit + 25)}>More sessions</button>
              )}
            </>
          ) : (
            <p>No matching sessions recorded.</p>
          )}
        </>
      )}
    </div>
  );
}
export function PlayerRecord({
  tab,
  id,
  name,
  profile,
  live,
  running,
  refresh,
  access = () => true,
  pluginVersion,
  lastSeen,
}: {
  tab: string;
  id: string;
  name: string;
  profile?: PlayerProfile;
  live?: Live;
  running: boolean;
  refresh: () => void;
  access?: (permission: string) => boolean;
  pluginVersion?: string | null;
  lastSeen?: number | null;
}) {
  const [notes, edit] = useState(profile?.notes ?? '');
  const [notice, report] = useState('');
  const [busy, lock] = useState(false);
  const [details, setDetails] =
    useState<
      Awaited<ReturnType<Window['doal']['getPlayerDetails']>>['details']
    >();
  const [records, log] = useState<
    Awaited<ReturnType<Window['doal']['getPlayerModerationHistory']>>
  >([]);
  const [rev, bump] = useState(0);
  const [statFilter,setStatFilter]=useState('');
  const [reason, setReason] = useState('');
  const [action, choose] = useState('kick');
  const [minutes, change] = useState(60);
  useEffect(() => {
    edit(profile?.notes ?? '');
  }, [profile?.notes]);
  useEffect(() => {
    let active = true;
    window.doal
      .getPlayerDetails(id, name)
      .then((r) => {
        if (active) setDetails(r.details);
      })
      .catch(() => {
        if (active) setDetails(undefined);
      });
    if (access('audit')) window.doal
      .getPlayerModerationHistory(id)
      .then((rows) => {
        if (active)
          log(
            rows
              .filter((r) => r.playerName.toLowerCase() === name.toLowerCase())
              .sort((a, b) => b.timestamp - a.timestamp),
          );
      })
      .catch((e) => {
        if (active) report(String(e));
      });
    return () => {
      active = false;
    };
  }, [id, name, rev]);
  async function run(
    task: () => Promise<{ ok: boolean; error?: string }>,
    success: string,
  ) {
    report('Working...');
    lock(true);
    try {
      const result = await task();
      if (!result.ok) throw Error(result.error);
      report(success);
      refresh();
      bump((n) => n + 1);
    } catch (error) {
      report(String(error));
    } finally {
      lock(false);
    }
  }
  const moderationActions = [['kick', 'moderate'], ['ban', 'bans'], ['temp-ban', 'bans'], ['unban', 'bans'],
    ['op', 'op'], ['deop', 'op'], ['whitelist-add', 'whitelist'], ['whitelist-remove', 'whitelist']]
    .filter(([, permission]) => access(permission)).map(([action]) => action);
  const selectedAction = moderationActions.includes(action) ? action : moderationActions[0];
  const inGameTicks = details ? readPlayerStatistic(details.stats, "play_time", "play_one_minute") : undefined;
  const deaths = details ? readPlayerStatistic(details.stats, "deaths") : undefined;
  const kills = details ? readPlayerStatistic(details.stats, "mob_kills") : undefined;
  const session = profile?.sessions.find((s) => s.leftAt === null);
  const active = session ? Math.max(0, Date.now() - session.joinedAt) : 0;
  return (
    <div className="companion player-record doal-record" data-tab={tab}>
      <p>
        {live?.uuid ?? profile?.uuid ?? details?.uuid ?? 'UUID unavailable'}
      </p>
      {profile && (
        <>
          <p>
            First seen {when(profile.firstSeen)} · Last seen{' '}
            {when(profile.lastSeen)} · Total{' '}
            {duration(profile.totalPlaytimeMs + active)}{' '}
            {session && ' · Current ' + duration(active)}
          </p>
          <details className="doal-notes" open={tab==='Notes'}>
            <summary>Sessions and notes</summary>
            <textarea
              readOnly={!access('moderate')}
              aria-label="Player notes"
              placeholder="Private notes"
              maxLength={2000}
              value={notes}
              onChange={(e) => edit(e.target.value)}
            />
            {access('moderate') && <button
              disabled={busy || profile.notes === notes}
              onClick={() =>
                run(
                  () =>
                    window.doal.savePlayerNotes(
                      id,
                      profile.uuid ?? name.toLowerCase(),
                      notes,
                    ),
                  'Notes saved.',
                )
              }
            >
              Save notes
            </button>}
            {profile.sessions
              .slice()
              .reverse()
              .map((s, i) => (
                <p key={i}>
                  {when(s.joinedAt)} → {s.leftAt ? when(s.leftAt) : 'Online'} ·{' '}
                  {duration(s.leftAt ? s.durationMs : active)}
                </p>
              ))}
          </details>
        </>
      )}
      {tab === "Statistics" && details?.dataAvailable.statistics && <dl className="doal-vitals">
        <div><dt>World playtime</dt><dd>{inGameTicks === undefined ? "Unavailable" : duration(inGameTicks * 50)}</dd></div>
        <div><dt>Deaths</dt><dd>{deaths ?? "Unavailable"}</dd></div>
        <div><dt>Player kills</dt><dd>{readPlayerStatistic(details.stats,"player_kills") ?? "Unavailable"}</dd></div>
        <div><dt>Jumps</dt><dd>{readPlayerStatistic(details.stats,"jump") ?? "Unavailable"}</dd></div>
        <div><dt>Walked</dt><dd>{readPlayerStatistic(details.stats,"walk_one_cm") === undefined ? "Unavailable" : ((readPlayerStatistic(details.stats,"walk_one_cm")!)/100000).toFixed(2)+" km"}</dd></div>
        <div><dt>Mob kills</dt><dd>{kills ?? "Unavailable"}</dd></div>
        <div><dt>Advancements</dt><dd>{details.dataAvailable.advancements ? details.advancements.completed : "Unavailable"}</dd></div>
      </dl>}
      {tab==='Statistics'&&details?.dataAvailable.statistics&&<section className="account-card"><h3>Combat, activity and interaction statistics</h3><dl className="doal-vitals">{statMetrics.map(([label,key,scale,suffix])=>{const n=customStat(details.stats,key);return <div key={key}><dt>{label}</dt><dd>{n===undefined?'Unavailable':(n/scale).toLocaleString(undefined,{maximumFractionDigits:1})+suffix}</dd></div>})}</dl>
      <h3>Travel by movement type</h3><dl className="doal-vitals">{travelStats(details.stats).map(({mode,cm})=><div key={mode}><dt>{mode.replaceAll('_',' ')}</dt><dd>{(cm/100000).toFixed(2)} km</dd></div>)}</dl>
      <h3>Activity breakdown</h3>{['mined','crafted','used','picked_up','dropped','broken','killed','killed_by'].map(group=>{const r=rankedStats(details.stats,group);return r&&<details key={group}><summary>{group.replaceAll('_',' ')} · {r.total.toLocaleString()} total · {r.distinct} types</summary>{r.top.map(([key,value])=><p key={key}>{key} · {value.toLocaleString()}</p>)}</details>})}</section>}
      {details ? (
        <details className="doal-statistics" open={tab==='Statistics'}>
          <summary>
            {details.totals.trackedStatistics} statistics ·{' '}
            {details.advancements.completed} advancements
          </summary>
          <input aria-label="Filter statistics" placeholder="Filter statistics" value={statFilter} onChange={e=>setStatFilter(e.target.value)}/>
          {Object.entries(details.stats).map(([k, v]) => (
            <details key={k}>
              <summary>{k}</summary>
              {Object.entries(v ?? {}).filter(([stat])=>`${k} ${stat}`.toLowerCase().includes(statFilter.toLowerCase())).map(([stat, value]) => (
                <p key={stat}>
                  {stat} · {String(value)}
                </p>
              ))}
            </details>
          ))}
          {details.advancements.entries.map((key) => (
            <p key={key}>{key}</p>
          ))}
        </details>
      ) : (
        <p className="doal-statistics">No world statistics available.</p>
      )}
      <details className="doal-history" open={tab==='History'}>
        <summary>Moderation and action history ({records.length})</summary>
        {!!moderationActions.length && <div className="companion-row">
          <select
            value={selectedAction}
            aria-label="Moderation action"
            onChange={(e) => choose(e.target.value)}
          >
            {moderationActions.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          {selectedAction === 'temp-ban' && (
            <label>
              Minutes{' '}
              <input
                type="number"
                min="1"
                max="525600"
                value={minutes}
                onChange={(e) => change(Number(e.target.value))}
              />
            </label>
          )}
          <input
            placeholder="Reason"
            aria-label="Reason"
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button
            disabled={
              busy ||
              (selectedAction === 'temp-ban' && (running || !!live)) ||
              (selectedAction === 'kick' && !running)
            }
            onClick={() => {
              if (window.confirm(selectedAction + ' ' + name + '?'))
                void run(
                  () =>
                    selectedAction === 'temp-ban'
                      ? window.doal.temporarilyBanPlayer(
                          id,
                          name,
                          minutes,
                          reason,
                        )
                      : window.doal.moderatePlayer(id, name, selectedAction, reason),
                  running
                    ? 'Command submitted. Check console for result.'
                    : 'Player list updated.',
                );
            }}
          >
            Apply
          </button>
        </div>}
        {selectedAction === 'temp-ban' && (
          <p>Stop the server before setting an expiration.</p>
        )}
        {records.map((r) => (
          <p key={r.id}>
            {when(r.timestamp)} · {r.action} · {r.reason}
          </p>
        ))}
      </details>
      {tab==='Overview'&&details?.saved&&<section className="account-card"><h3>Saved player data</h3><small>Last saved {when(details.saved.savedAt)}. This is disk data, not a live snapshot.</small><p>Health: {details.saved.health??'Unknown'} · Food: {details.saved.food??'Unknown'}</p>{details.saved.lastDeath&&<p>Last saved death: {details.saved.lastDeath.dimension} · {details.saved.lastDeath.x}, {details.saved.lastDeath.y}, {details.saved.lastDeath.z}</p>}{access('offline-heal')&&!running&&<button disabled={busy} onClick={()=>{if(window.confirm('Heal the saved player up to the supported health target? A full backup is created first.'))void run(()=>window.doal.healOfflinePlayer(id,name),'Saved health updated.')}}>Heal offline player</button>}{running&&access('moderate')&&details.saved.lastDeath&&<button disabled={busy} onClick={()=>{if(window.confirm('Teleport this online player to their last saved death position? The location may be stale or unsafe in-game.'))void run(()=>window.doal.teleportLastDeath(id,name),'Teleport command sent; check console for result.')}}>Teleport to saved death</button>}</section>}
      {!live && ['Overview','Inventory','Effects'].includes(tab) && <p className="doal-offline">{running ? 'No current snapshot. A connected Companion and an online player are required.' : 'The server is offline.'}</p>}
      {tab === 'Effects' && live && <section><h3>Active status effects</h3>
        {!live.effects ? <p>Effect telemetry is unavailable.</p> : live.effects.length === 0 ? <p>No active status effects.</p> :
          <ul>{live.effects.map(effect => <li key={effect.id}>{readableItem(effect.id)} ? Level {effect.level ?? 'unknown'}{effect.ticks === -1 ? ' ? Infinite' : effect.ticks != null ? ' ? ' + Math.ceil(effect.ticks / 20) + ' s' : ''}</li>)}</ul>}
      </section>}
      {live && ['Overview','Inventory'].includes(tab) && (
        <Inventory
          tab={tab}
          key={live.uuid}
          player={live}
          disabled={busy}
          playerControls={access('moderate') && !!pluginVersion && !pluginVersion.includes('fabric')}
          writable={access('inventory-write') && (live.inventoryWritable || pluginVersion === '1.1.0')}
          lastSeen={lastSeen}
          send={(type, payload) =>
            run(
              () =>
                window.doal.sendCompanionCommand(id, type, {
                  player: name,
                  uuid: live.uuid,
                  ...payload,
                }),
              'Companion confirmed the action.',
            )
          }
        />
      )}
      <div role="status">{notice}</div>
    </div>
  );
}

const equipment = ['Boots', 'Leggings', 'Chestplate', 'Helmet', 'Offhand'];
const range = (first: number, length: number) => Array.from({ length }, (_, i) => i + first);
const inventoryGroups = [
  { name: 'Armor and offhand', slots: [39, 38, 37, 36, 40] },
  { name: 'Main inventory', slots: range(9, 27) },
  { name: 'Hotbar', slots: range(0, 9) },
  { name: 'Ender Chest', slots: range(41, 27) },
];
const readableItem = (item: string) => item.replace(/^minecraft:/, '').replace(/_/g, ' ').toLowerCase();
function slotName(slot: number) {
  if (slot >= 41) return 'Ender Chest ' + (slot - 40);
  if (slot >= 36) return equipment[slot - 36];
  return slot < 9 ? 'Hotbar ' + (slot + 1) : 'Inventory ' + (slot - 8);
}

function Inventory({ tab, player, disabled, writable, playerControls, lastSeen, send }: {
  tab: string;
  player: Live;
  disabled: boolean;
  writable: boolean;
  playerControls: boolean;
  lastSeen?: number | null;
  send: (type: string, payload: Record<string, string>) => void;
}) {
  const [selected, setSelected] = useState(0);
  const [destination, setDestination] = useState('');
  const [item, setItem] = useState('');
  const [amount, setAmount] = useState('');
  const [levels, setLevels] = useState('1');
  const [follow, setFollow] = useState('');
  const stacks = new Map(player.inventory.map(stack => [stack.slot, stack]));
  const stack = stacks.get(selected);
  const selectedName = slotName(selected);
  const progress = player.experienceProgress;
  if (tab === 'Overview') return (<>
    <dl className="doal-vitals">
      {[
        ['Health', player.health], ['Hunger', player.food], ['Armor', player.armor],
        ['XP level', player.level == null ? undefined : player.level + (progress == null ? '' : ' · ' + Math.round(progress * 100) + '%')],
        ['Game mode', player.mode?.toLowerCase()], ['Ping', player.ping == null ? undefined : player.ping + ' ms'],
        ['Deaths', player.deaths],
        ['Dimension', readableItem(player.dimension ?? player.world)],
        ['Position', player.x == null ? undefined : [player.x, player.y, player.z].join(', ')],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 'Unavailable'}</dd></div>)}
    </dl>
    {playerControls && <div className="companion-row">
      <label>Levels <input type="number" min={1} max={100} value={levels} onChange={event => setLevels(event.target.value)} /></label>
      <button disabled={disabled || !/^(?:[1-9][0-9]?|100)$/.test(levels)} onClick={() => send('experience', { amount: levels })}>Add levels</button>
      {player.mode === 'SPECTATOR' && <><label>Player to follow <input value={follow} maxLength={16} onChange={event => setFollow(event.target.value)} /></label>
        <button disabled={disabled || !/^[a-z0-9_]{1,16}$/i.test(follow)} onClick={() => send('follow_player', { target: follow })}>Follow</button></>}
    </div>}
  </>);
  if (player.inventoryOmitted) return <p className="doal-offline">Inventory data is unavailable for this player.</p>;
  const editable = writable && inventoryMode(player.mode);
  const editableSlot = editable && (selected < 36 || (selected >= 41 && player.enderWritable));
  const minSlot=selected>=41?41:0, maxSlot=selected>=41?67:35;
  const usable = !disabled && editableSlot;
  const target = Number(destination);
  const canMove = !!stack?.revision && usable && destination.trim() !== '' && Number.isInteger(target) &&
    target >= minSlot && target <= maxSlot && target !== selected && !stacks.has(target);
  const validAmount = Number.isInteger(Number(amount)) && Number(amount) >= 1 && Number(amount) <= 64;
  const maxDamage = stack?.maxDamage;
  const remaining = maxDamage ? Math.max(0, maxDamage - (stack?.damage ?? 0)) : undefined;
  const revision = { slot: String(selected), revision: stack?.revision ?? '' };
  return (
    <div className="doal-inventory-view">
      <p className="doal-inventory-status">Live {lastSeen ? '· Updated ' + new Date(lastSeen).toLocaleTimeString() : ''}
        {!editable && ' · Read-only'}</p>
      <div className="doal-slot-groups">
        {inventoryGroups.map(group => <section key={group.name}>
          <h3>{group.name}</h3>
          <div className="doal-slot-grid" data-equipment={group.slots.length === 5}>
            {group.slots.map(index => {
              const item = stacks.get(index);
              const icon = item ? inventoryIcon(item.item) : undefined;
              const name = item ? item.label ?? readableItem(item.item) : 'Empty';
              const description = [slotName(index), name, item && item.amount + ' items',
                item?.damage === undefined ? '' : 'Damage ' + item.damage, ...(item?.enchants ?? []), ...(item?.storedEnchants ?? [])].filter(Boolean).join(' · ');
              return <button type="button" key={index} aria-pressed={selected === index} title={description}
                aria-label={description} onClick={() => setSelected(index)}>
                {icon ? <img src={icon} alt="" width={24} height={24} draggable={false} />
                  : <span>{item ? name : index >= 36 && index <= 40 ? equipment[index - 36] : ''}</span>}
                {item && <strong>{item.amount}</strong>}
              </button>;
            })}
          </div>
        </section>)}
      </div>
      <section className="doal-slot-details" aria-label="Selected slot">
        <h3>{selectedName}</h3>
        {stack ? <>
          <p>{stack.amount} × {stack.label ?? readableItem(stack.item)}</p>
          {remaining !== undefined && maxDamage ? <label>Durability <meter min={0} max={maxDamage} value={remaining} />
            {remaining}/{maxDamage}</label> : stack.damage !== undefined && <p>Damage {stack.damage}</p>}
          {stack.label && <small className="doal-item-id">{stack.item.toLowerCase()}</small>}
          {stack.enchants.length > 0 && <ul>{stack.enchants.map(enchant => <li key={enchant}>{readableItem(enchant)}</li>)}</ul>}
          {stack.storedEnchants.length > 0 && <><small>Stored enchantments</small>
            <ul>{stack.storedEnchants.map(enchant => <li key={enchant}>{readableItem(enchant)}</li>)}</ul></>}
          {editableSlot && stack.revision && <div className="companion-row">
            <label>Destination slot <input type="number" min={minSlot} max={maxSlot} value={destination} onChange={event => setDestination(event.target.value)} /></label>
            <button disabled={!canMove} onClick={() => send('move_stack', { ...revision, destination: String(target) })}>Move stack</button>
            <button disabled={!usable} onClick={() => {
              if (window.confirm('Remove ' + stack.amount + ' × ' + (stack.label ?? readableItem(stack.item)) + ' from ' + player.name + '?'))
                send('remove_stack', revision);
            }}>Remove stack</button>
          </div>}
        </> : <p>Empty slot</p>}
        {!stack && editableSlot && <div className="companion-row">
          <label>Item ID <input value={item} maxLength={80} placeholder="stone" onChange={event => setItem(event.target.value)} /></label>
          <label>Count <input type="number" min={1} max={64} value={amount} onChange={event => setAmount(event.target.value)} /></label>
          <button disabled={!usable || !validAmount || !/^[a-z0-9_]+$/i.test(item.trim())} onClick={() =>
            send('give_stack', { slot: String(selected), amount, item: item.trim() })}>Give item</button>
        </div>}
      </section>
    </div>
  );
}
