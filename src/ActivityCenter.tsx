import { useState, useEffect, useRef } from 'react';
import { Bell, PanelLeft } from 'lucide-react';
import './dashboard.css';

const defaults = {
  theme: 'dark',
  accent: '#a2caff',
  scale: 100,
  collapsed: false,
  system: true,
  activity: true,
  charts: true,
  alerts: true,
  muted: [] as string[],
};
type Preferences = typeof defaults;
const key = 'doal.appearance.1';
function validated(raw: unknown): Preferences {
  if (!raw || typeof raw !== 'object')
    throw Error('Expected an appearance settings file.');
  const v = raw as Preferences;
  if (
    !['dark', 'light'].includes(v.theme) ||
    !/^#[0-9a-f]{6}$/i.test(v.accent) ||
    ![90, 100, 110, 120].includes(v.scale) ||
    !Array.isArray(v.muted) ||
    v.muted.some((category) => typeof category !== 'string')
  )
    throw Error('Invalid settings file.');
  for (const flag of [
    'collapsed',
    'system',
    'activity',
    'charts',
    'alerts',
  ] as const)
    if (typeof v[flag] !== 'boolean') throw Error('Invalid preference.');
  return Object.fromEntries(
    Object.keys(defaults).map((k) => [k, v[k as keyof Preferences]]),
  ) as Preferences;
}
function preferences() {
  try {
    return validated(JSON.parse(localStorage.getItem(key) ?? 'null'));
  } catch {
    return defaults;
  }
}
export function usePreferences() {
  const [value, set] = useState(preferences);
  useEffect(() => {
    const read = () => set(preferences());
    window.addEventListener('doal-preferences', read);
    return () => window.removeEventListener('doal-preferences', read);
  }, []);
  function save(patch: Partial<Preferences>) {
    localStorage.setItem(
      key,
      JSON.stringify(validated({ ...preferences(), ...patch })),
    );
    window.dispatchEvent(new Event('doal-preferences'));
  }
  return { value, save };
}
type Notice = {
  serverId: string;
  message: string;
  category: string;
  at: number;
  id: string;
  read: boolean;
};
const historyKey = 'doal.activity.1';
function history(): Notice[] {
  try {
    const items = JSON.parse(localStorage.getItem(historyKey) ?? '[]');
    return Array.isArray(items)
      ? items
          .filter(
            (item) =>
              item &&
              typeof item.id === 'string' &&
              typeof item.category === 'string' &&
              typeof item.message === 'string' &&
              Number.isFinite(item.at),
          )
          .slice(0, 150)
      : [];
  } catch {
    return [];
  }
}
function saveHistory(items: Notice[]) {
  localStorage.setItem(historyKey, JSON.stringify(items.slice(0, 150)));
  window.dispatchEvent(new Event('doal-history'));
}
function useHistory() {
  const [items, set] = useState(history);
  useEffect(() => {
    const read = () => set(history());
    window.addEventListener('doal-history', read);
    return () => window.removeEventListener('doal-history', read);
  }, []);
  return items;
}
export function Recent({
  servers,
  open,
}: {
  servers: ManagedServer[];
  open: (server: ManagedServer) => void;
}) {
  const entries = useHistory();
  if (!entries.length)
    return (
      <div className="simple-empty">Server activity will appear here.</div>
    );
  return (
    <div className="activity-list">
      {entries.slice(0, 6).map((entry) => {
        const server = servers.find((s) => s.id === entry.serverId);
        return (
          <button
            key={entry.id}
            disabled={!server}
            onClick={() => server && open(server)}
          >
            <small>
              {server?.name ?? entry.category} ·{' '}
              {new Date(entry.at).toLocaleTimeString()}
            </small>
            {entry.message}
          </button>
        );
      })}
    </div>
  );
}
export function ActivityCenter({
  servers,
  open,
}: {
  servers: ManagedServer[];
  open: (server: ManagedServer, category: string) => void;
}) {
  const entries = useHistory();
  const { value, save } = usePreferences();
  const [expanded, toggle] = useState(false);
  const [unreadOnly, filter] = useState(false);
  const [toast, show] = useState<Notice | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const unread = entries.filter((e) => !e.read).length;
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.scheme = value.theme;
    root.dataset.compact = String(value.collapsed);
    root.style.setProperty('--highlight', value.accent);
    root.style.zoom = String(value.scale / 100);
  }, [value]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => show(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const receive = (event: Event) => {
      const item = (event as CustomEvent<Notice>).detail;
      if (
        typeof item?.message !== 'string' ||
        !item.message.trim() ||
        typeof item.category !== 'string'
      )
        return;
      const config = preferences();
      if (config.muted.includes(item.category)) return;
      const entry = {
        message: item.message.slice(0, 400),
        category: item.category.slice(0, 40),
        serverId: item.serverId,
        at: Date.now(),
        id: crypto.randomUUID(),
        read: false,
      };
      saveHistory([entry, ...history()]);
      if (config.alerts) show(entry);
    };
    const seen = new Map<string, number>();
    const notify = (serverId: string, connected: boolean) =>
      window.dispatchEvent(
        new CustomEvent('doal-notification', {
          detail: {
            serverId,
            category: 'Companion',
            message: connected
              ? 'Companion connected'
              : 'Companion disconnected',
          },
        }),
      );
    const off = window.doal.onCompanionStatusChanged((item) => {
      if (item.connected && item.lastSeen) {
        if (!seen.has(item.serverId)) notify(item.serverId, true);
        seen.set(item.serverId, item.lastSeen);
      }
    });
    const timer = setInterval(() => {
      for (const [id, at] of seen)
        if (Date.now() - at > 15000) {
          seen.delete(id);
          notify(id, false);
        }
    }, 5000);
    const keyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        toggle(false);
        show(null);
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        save({ collapsed: !preferences().collapsed });
      }
    };
    const outside = (e: MouseEvent) => {
      if (!panel.current?.contains(e.target as Node)) toggle(false);
    };
    window.addEventListener('doal-notification', receive);
    window.addEventListener('keydown', keyDown);
    window.addEventListener('mousedown', outside);
    return () => {
      off();
      clearInterval(timer);
      window.removeEventListener('doal-notification', receive);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('mousedown', outside);
    };
  }, []);
  return (
    <div ref={panel} className="activity-center">
      <button
        className="secondary-button"
        title="Toggle server sidebar (Ctrl+B)"
        aria-label="Toggle server sidebar"
        onClick={() => save({ collapsed: !value.collapsed })}
      >
        <PanelLeft size={16} />
      </button>
      <button
        className="secondary-button"
        aria-expanded={expanded}
        onClick={() => toggle(!expanded)}
      >
        <Bell size={16} />
        Activity {unread || ''}
      </button>
      {toast && !expanded && (
        <button
          className="activity-toast"
          aria-live="polite"
          onClick={() => {
            toggle(true);
            show(null);
          }}
        >
          {servers.find((s) => s.id === toast.serverId)?.name ?? toast.category}{' '}
          · {toast.message}
        </button>
      )}
      {expanded && (
        <div className="activity-pop panel">
          <h2>Notifications</h2>
          <div className="companion-row">
            <button
              className="secondary-button"
              onClick={() => filter(!unreadOnly)}
            >
              {unreadOnly ? 'Show all' : 'Only unread'}
            </button>
            <button
              className="secondary-button"
              disabled={!unread}
              onClick={() =>
                saveHistory(history().map((e) => ({ ...e, read: true })))
              }
            >
              Mark all read
            </button>
            <button
              className="secondary-button"
              disabled={!entries.length}
              onClick={() => {
                if (window.confirm('Clear notification history?')) {
                  saveHistory([]);
                  show(null);
                }
              }}
            >
              Clear
            </button>
          </div>
          {(!entries.length || (unreadOnly && !unread)) && (
            <p>No notifications to show.</p>
          )}
          {entries
            .filter((e) => !unreadOnly || !e.read)
            .map((e) => {
              const server = servers.find((s) => s.id === e.serverId);
              return (
                <div
                  key={e.id}
                  className={'notice ' + (e.read ? '' : 'unread')}
                >
                  <button
                    onClick={() => {
                      saveHistory(
                        history().map((item) =>
                          item.id === e.id ? { ...item, read: true } : item,
                        ),
                      );
                      if (server) {
                        toggle(false);
                        show(null);
                        open(server, e.category);
                      }
                    }}
                  >
                    <small>
                      {server?.name ?? e.category} ·{' '}
                      {new Date(e.at).toLocaleString()}
                    </small>
                    {e.message}
                  </button>
                  <button
                    aria-label={e.read ? 'Mark unread' : 'Mark read'}
                    title={e.read ? 'Mark unread' : 'Mark read'}
                    onClick={() =>
                      saveHistory(
                        history().map((item) =>
                          item.id === e.id
                            ? { ...item, read: !item.read }
                            : item,
                        ),
                      )
                    }
                  >
                    {e.read ? '○' : '●'}
                  </button>
                  <button
                    aria-label="Dismiss"
                    onClick={() =>
                      saveHistory(history().filter((item) => item.id !== e.id))
                    }
                  >
                    ×
                  </button>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
export function Appearance() {
  const { value, save } = usePreferences();
  const [directory, setDirectory] = useState('');
  const [message, report] = useState('');
  const entries = useHistory();
  const file = useRef<HTMLInputElement>(null);
  async function storage(action: string) {
    try {
      setDirectory(await window.doal.monitorAction(action));
    } catch (e) {
      report(String(e));
    }
  }
  useEffect(() => {
    void storage('get');
  }, []);
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'doal-appearance.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="panel companion preferences">
      <h2>Appearance and dashboard</h2>
      <div className="companion-row">
        <label>
          Theme{' '}
          <select
            value={value.theme}
            onChange={(e) => save({ theme: e.target.value })}
          >
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </label>
        <label>
          Accent{' '}
          <input
            type="color"
            value={value.accent}
            onChange={(e) => save({ accent: e.target.value })}
          />
        </label>
        <label>
          Scale{' '}
          <select
            value={value.scale}
            onChange={(e) => save({ scale: Number(e.target.value) })}
          >
            {[90, 100, 110, 120].map((n) => (
              <option key={n} value={n}>
                {n}%
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="companion-row">
        {(['collapsed', 'system', 'activity', 'charts', 'alerts'] as const).map(
          (name, i) => (
            <label key={name}>
              <input
                type="checkbox"
                checked={value[name]}
                onChange={(e) => save({ [name]: e.target.checked })}
              />
              {
                [
                  'Compact sidebar',
                  'System resources',
                  'Recent activity',
                  'Charts',
                  'In-app banners',
                ][i]
              }
            </label>
          ),
        )}
      </div>
      <details>
        <summary>Notification categories</summary>
        {[
          ...new Set([
            'Companion',
            ...entries.map((e) => e.category),
            ...value.muted,
          ]),
        ].map((category) => (
          <label key={category}>
            <input
              type="checkbox"
              checked={!value.muted.includes(category)}
              onChange={(e) =>
                save({
                  muted: e.target.checked
                    ? value.muted.filter((v) => v !== category)
                    : [...value.muted, category],
                })
              }
            />
            {category}
          </label>
        ))}
      </details>
      <div className="companion-row">
        <button onClick={download}>Export preferences</button>
        <button onClick={() => file.current?.click()}>
          Import preferences
        </button>
        <input
          ref={file}
          type="file"
          hidden
          accept=".json"
          onChange={async (e) => {
            const upload = e.target.files?.[0];
            e.target.value = '';
            if (!upload) return;
            try {
              if (upload.size > 16384)
                throw Error('Choose a settings file smaller than 16 KB.');
              const next = validated(JSON.parse(await upload.text()));
              if (confirm('Replace appearance and dashboard preferences?')) {
                save(next);
                report('Preferences imported.');
              }
            } catch (error) {
              report(String(error));
            }
          }}
        />
        <button
          onClick={() => {
            if (confirm('Reset appearance and dashboard preferences?'))
              save(defaults);
          }}
        >
          Reset preferences
        </button>
      </div>
      <h2>Default folder for new servers</h2>
      <p>{directory}</p>
      <div className="companion-row">
        <button onClick={() => storage('choose')}>Choose folder</button>
        <button onClick={() => storage('reset')}>Use Documents</button>
      </div>
      {message && <span role="status">{message}</span>}
    </section>
  );
}
