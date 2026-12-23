import { useEffect, useState } from 'react';
import { modes, playerActions, companionCompatibility } from './companion';
import { nativeActions, nativeVersion } from './nativeCompanion';

export default function CompanionPanel({
  serverId,
  running,
}: {
  serverId: string;
  running: boolean;
}) {
  const [compatibility,setCompatibility]=useState<string>('Checking server compatibility...');
  useEffect(()=>{let active=true;void window.doal.detectServer(serverId).then(d=>{if(active)setCompatibility(companionCompatibility(d.software,d.minecraftVersion))}).catch(()=>{if(active)setCompatibility('Compatibility detection unavailable.')});return()=>{active=false}},[serverId,running]);
  const [status, setStatus] = useState<DOALCompanionStatus | null>(null);
  const [frame, setFrame] = useState<string | null>(null);
  const [selectedPlayer,setSelectedPlayer]=useState('');
  const native=nativeVersion(status?.pluginVersion);
  useEffect(()=>{setSelectedPlayer('');setViewing(false);},[serverId]);
  const [viewing, setViewing] = useState(false);
  useEffect(() => {
    setFrame(null);
    if (!viewing || !running) return;
    let active = true;
    let pending = false;
    let expires: ReturnType<typeof setTimeout> | undefined;
    const refreshFrame = async () => {
      if (document.hidden) {setFrame(null);return;}
      if (pending) return;
      pending = true;
      try {
        const next = native&&!selectedPlayer?null:await window.doal.getLastPOVFrame(serverId,native?selectedPlayer:undefined);
        if (active && !document.hidden) {
          clearTimeout(expires);
          const left = next ? 3000 - (Date.now()-next.updatedAt) : 0;
          setFrame(left > 0 ? next?.dataUrl ?? null : null);
          if (left>0) expires=setTimeout(()=>setFrame(null),left);
        }
      } catch (error) {
        if (active) {
          setFrame(null);
          if (/permission|sign in|not authorized/i.test(String(error))) setViewing(false);
        }
      }
      finally { pending = false; }
    };
    const timer = setInterval(() => void refreshFrame(), 500);
    document.addEventListener('visibilitychange', refreshFrame);
    void refreshFrame();
    return () => { active = false; clearTimeout(expires); clearInterval(timer); document.removeEventListener('visibilitychange', refreshFrame); };
  }, [serverId, viewing, running, native, selectedPlayer]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState('heal');
  const [events, setEvents] = useState<string[]>([]);
  const [revision, refresh] = useState(0);
  const [jars, setJars] = useState<{ fileName: string; active: boolean }[]>([]);
  useEffect(() => {
    let active = true;
    const off = window.doal.onCompanionStatusChanged((next) => {
      if (next.serverId === serverId) setStatus((old) => ({ ...old, ...next }));
    });
    const stop = window.doal.onCompanionPlayerEvent((event) => {
      if (
        event.serverId === serverId &&
        event.playerName &&
        ['player_join', 'player_leave'].includes(event.type)
      )
        setEvents((old) => [
          event.playerName +
            ' ' +
            (event.type === 'player_join' ? 'joined' : 'left'),
          ...old.slice(0, 4),
        ]);
    });
    Promise.all([
      window.doal.getCompanionStatus(serverId),
      window.doal.getInstalledServerJars(serverId),
    ])
      .then(([next, list]) => {
        if (!active) return;
        setStatus((old) =>
          old && (old.lastSeen ?? 0) > (next.lastSeen ?? 0)
            ? { ...old, installedVersion: next.installedVersion }
            : next,
        );
        if (!list.ok) throw Error(list.error);
        setJars(list.jars);
      })
      .catch((error) => {
        if (active) setNotice(String(error));
      });
    return () => {
      active = false;
      off();
      stop();
    };
  }, [serverId, revision]);
  useEffect(() => {
    if (!status?.connected) return;
    const timer = setTimeout(
      () =>
        setStatus((old) =>
          old?.lastSeen === status.lastSeen
            ? { ...old, connected: false }
            : old,
        ),
      Math.max(0, (status.lastSeen ?? 0) + 15000 - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [status]);
  async function run(
    task: () => Promise<{ ok: boolean; error?: string }>,
    success: string,
    reload = false,
  ) {
    setBusy(true);
    setNotice('Working...');
    try {
      const result = await task();
      if (!result.ok) throw Error(result.error || 'Operation failed');
      setNotice(success);
      if (reload) refresh((n) => n + 1);
    } catch (error) {
      setNotice(String(error));
    } finally {
      setBusy(false);
    }
  }
  function send(type: string, data: Record<string, string> = {}) {
    if (
      ['op', 'deop', 'kick', 'whitelist_remove'].includes(type) &&
      !window.confirm(type + ' ' + data.player + '?')
    )
      return;
    void run(
      () => window.doal.sendCompanionCommand(serverId, type, data),
      'Plugin confirmed ' + type.replaceAll('_', ' ') + '.',
    );
  }
  const online = status?.connected;
  const locked = running || busy || online;
  return (
    <div className="companion">
      <h2>DOAL Companion</h2>
      <section className="companion" style={{ marginBottom: 16 }}>
        <h3>{native?'Player-shared game view':'Server-side POV preview'}</h3>
        {native?<><p>Actual Minecraft framebuffer, not the desktop. The player needs the matching client mod, must press F8 and confirm, then F1 to hide the HUD. F8 stops sharing. No recording. Frames expire automatically.</p><label>Player <select value={selectedPlayer} onChange={e=>setSelectedPlayer(e.target.value)}><option value="">Select an online player</option>{status?.players?.map(p=><option key={p.uuid} value={p.uuid}>{p.name}</option>)}</select></label></>:<p>Reconstructed terrain preview, not a screen capture. Players can enable or stop sharing with /doalpov.</p>}
        <button className="secondary-button" disabled={!running||(native&&!selectedPlayer)} onClick={() => setViewing(v => !v)}>{viewing ? 'Close viewer' : 'Open viewer'}</button>
        {viewing && running && (frame ? <img src={frame} alt={native?"Player-shared Minecraft game view":"Shared Minecraft terrain preview"} style={{ width: '100%', maxWidth: 640, imageRendering: 'pixelated' }} /> : <p>No active shared frame.</p>)}
      </section>
      <p>
        {compatibility} Local connection only.
      </p>
      <div>
        <strong>
          {!status ? 'Status unavailable' : online ? 'Connected' : 'Offline'}
        </strong>
        {' · Installed '}
        {status?.installedVersion ?? '—'}
        {' · Last heartbeat '}
        {status?.lastSeen
          ? new Date(status.lastSeen).toLocaleTimeString()
          : '—'}
      </div>
      <div className="companion-row">
        {jars.length > 1 && (
          <label>
            Startup JAR{' '}
            <select
              disabled={locked}
              value={jars.find((j) => j.active)?.fileName ?? ''}
              onChange={(e) => {
                const name = e.currentTarget.value;
                void run(
                  () => window.doal.setActiveServerJar(serverId, name),
                  'Startup JAR updated.',
                  true,
                );
              }}
            >
              <option disabled value="">
                Choose JAR
              </option>
              {jars.map((j) => (
                <option key={j.fileName}>{j.fileName}</option>
              ))}
            </select>
          </label>
        )}
        <button
          disabled={locked || !status}
          onClick={() => {
            if (
              window.confirm(
                'Back up and replace the Companion JAR and configuration? Make sure the server is stopped.',
              )
            )
              void run(
                () => window.doal.installCompanionPlugin(serverId),
                'Installed. Start the server to connect.',
                true,
              );
          }}
        >
          {status?.installedVersion ? 'Update or repair Companion' : 'Install Companion'}
        </button>
        <button
          disabled={busy}
          onClick={() => {
            setNotice('');
            refresh((n) => n + 1);
          }}
        >
          Refresh
        </button>
      </div>
      <div role="status">{notice}</div>
      {!online ? (
        <p>
          Stop the server before installation. Select Paper, Purpur, Fabric 26.4.1, Forge 1.20.1 or NeoForge 1.21.1. Native Companion JARs must be built first.
        </p>
      ) : (
        <>
          <h3>
            {status.playersOnline} online · {status.tps?.toFixed(1) ?? '—'} TPS
            · {status.mspt?.toFixed(1) ?? '—'} MSPT
          </h3>
          {events.length > 0 && <p>{events.join(' · ')}</p>}
          <form
            className="companion-row"
            onSubmit={(e) => {
              e.preventDefault();
              send('broadcast', {
                message: String(new FormData(e.currentTarget).get('message')),
              });
            }}
          >
            <input
              name="message"
              aria-label="Announcement"
              placeholder="Server announcement"
              maxLength={256}
              required
            />
            <button disabled={busy}>Announce</button>
            <button
              disabled={busy}
              type="button"
              onClick={() => send('save_all')}
            >
              Save players and worlds
            </button>
          </form>
          <form
            className="companion-row"
            onSubmit={(e) => {
              e.preventDefault();
              send(
                action,
                Object.fromEntries(new FormData(e.currentTarget)) as Record<
                  string,
                  string
                >,
              );
            }}
          >
            <datalist id="online-names">
              {status.players?.map((p) => (
                <option key={p.uuid}>{p.name}</option>
              ))}
            </datalist>
            <input
              name="player"
              list="online-names"
              aria-label="Player name"
              placeholder="Player name"
              required
              pattern="[A-Za-z0-9_]{1,16}"
            />
            <select
              aria-label="Action"
              value={action}
              onChange={(e) => setAction(e.target.value)}
            >
              {playerActions.filter(a=>!native||nativeActions.includes(a)).map((a) => (
                <option key={a} value={a}>
                  {a.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
            {action === 'set_gamemode' && (
              <select aria-label="Game mode" name="gamemode">
                {modes.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            )}
            {action === 'teleport_to_player' && (
              <input
                aria-label="Destination player"
                name="target"
                placeholder="To player"
                list="online-names"
                required
              />
            )}
            {action === 'kick' && (
              <input
                aria-label="Kick reason"
                name="reason"
                placeholder="Reason"
                maxLength={256}
                required
              />
            )}
            <button disabled={busy}>Apply</button>
          </form>
          {status.players?.map((p) => (
            <details key={p.uuid}>
              <summary>
                {p.name} · {p.world} · Health {p.health?.toFixed(1)} · Food{' '}
                {p.food}
              </summary>
              <p>
                {p.inventory
                  .map(
                    (i) =>
                      '#' +
                      i.slot +
                      ' ' +
                      i.item.toLowerCase().replaceAll('_', ' ') +
                      ' × ' +
                      i.amount,
                  )
                  .join(' · ') || (p.inventoryOmitted ? 'Inventory unavailable' : 'Empty inventory')}
              </p>
            </details>
          ))}
        </>
      )}
    </div>
  );
}
