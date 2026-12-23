import { memo, useEffect, useMemo, useRef, useState } from 'react';
const LogLines = memo(function LogLines({ lines, timestamps }: {lines: (ServerConsoleEvent & {logId?:number})[]; timestamps: boolean}) {
  let lastSecond: number | undefined;
  let time = '';
  return <>{lines.map((line, i) => {
    const second = Math.floor(line.timestamp / 1000);
    if (timestamps && second !== lastSecond) {
      lastSecond = second;
      time = new Date(line.timestamp).toLocaleTimeString();
    }
    return (
          <div
            className={
              'console-line console-' +
              line.stream +
              (/error|exception|fatal/i.test(line.text)
                ? ' console-stderr'
                : /warn/i.test(line.text)
                  ? ' log-warning'
                  : '')
            }
            key={line.logId ?? line.timestamp + '-' + i}
          >
            {timestamps && (
              <span className="console-time">
                {time}
              </span>
            )}
            <span>{line.text}</span>
          </div>
        );
  })}</>;
});

type Library = Awaited<ReturnType<Window['doal']['getConsoleCommandData']>>;
const suggestions = [
  'help',
  'list',
  'say',
  'save-all',
  'time query daytime',
  'whitelist list',
  'difficulty',
];
export default function ConsoleTools({
  id,
  live,
  entries,
  clear,
  readOnly = false,
}: {
  id: string;
  live: boolean;
  entries: ServerConsoleEvent[];
  clear: () => void;
  readOnly?: boolean;
}) {
  const [query, search] = useState('');
  const [filter, setFilter] = useState('all');
  const [timestamps, setTimes] = useState(true);
  const [follow, setFollow] = useState(true);
  const [frozen, freeze] = useState<ServerConsoleEvent[] | null>(null);
  const [input, setInput] = useState('');
  const [name, setName] = useState('');
  const [message, report] = useState('');
  const [busy, setBusy] = useState(false);
  const [library, setLibrary] = useState<Library>({
    history: [],
    saved: [],
    aliases: {},
  });
  const [remember, setRemember] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const position = useRef(-1);
  const draft = useRef('');
  const output = useRef<HTMLDivElement>(null);
  const history = useMemo(() => [...new Set([...recent, ...library.history])], [recent, library.history]);
  const visible = frozen ?? entries;
  const needle = query.toLowerCase();
  const lines = useMemo(() => !needle && filter === 'all' ? visible : visible.filter(
    (line) =>
      (!needle || line.text.toLowerCase().includes(needle)) &&
      (filter === 'all' ||
        filter === line.stream ||
        (filter === 'issues' &&
          (line.stream === 'stderr' ||
            /warn|error|exception|fatal/i.test(line.text)))),
  ), [visible, needle, filter]);
  // Keep search and pause on the full bounded history. Only mount the newest
  // lines during live follow to avoid laying out off-screen log bursts.
  const tail = useMemo(() => follow && !frozen && !needle && filter === 'all' && lines.length > 160
    ? lines.slice(-160) : lines, [follow, frozen, needle, filter, lines]);
  useEffect(() => {
    if (readOnly) return;
    let active = true;
    window.doal
      .getConsoleCommandData(id)
      .then((data) => {
        if (active) setLibrary(data);
      })
      .catch((e) => {
        if (active) report(String(e));
      });
    return () => {
      active = false;
    };
  }, [id, readOnly]);
  useEffect(() => {
    if (output.current && follow)
      output.current.scrollTop = output.current.scrollHeight;
  }, [visible, follow, query, filter]);
  function edit(value: string) {
    setInput(value);
    position.current = -1;
  }
  async function update(task: () => Promise<unknown>) {
    setBusy(true);
    report('');
    try {
      await task();
      setLibrary(await window.doal.getConsoleCommandData(id));
    } catch (e) {
      report(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    const value = input.trim();
    if (!value || busy || !live) return;
    setBusy(true);
    report('');
    try {
      const result = await window.doal.sendServerCommand(id, value);
      if (!result.ok) throw Error(result.error);
      edit('');
      setRecent((old) =>
        [value, ...old.filter((v) => v !== value)].slice(0, 100),
      );
      if (remember) await window.doal.recordConsoleCommand(id, value);
    } catch (e) {
      report(String(e));
    } finally {
      setBusy(false);
    }
  }
  function exportLog() {
    const url = URL.createObjectURL(
      new Blob(
        [
          lines
            .map(
              (line) =>
                new Date(line.timestamp).toISOString() +
                ' [' +
                line.stream +
                '] ' +
                line.text,
            )
            .join('\n'),
        ],
        { type: 'text/plain' },
      ),
    );
    const anchor = document.createElement('a');
    anchor.download = 'doal-console-' + Date.now() + '.log';
    anchor.href = url;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="console-panel">
      <div className="companion console-options">
        <div className="companion-row">
          <input
            type="search"
            aria-label="Search console"
            placeholder="Search console"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Output filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">All output</option>
            <option value="issues">Warnings and errors</option>
            <option value="stderr">Standard error</option>
            <option value="stdout">Standard output</option>
            <option value="system">System</option>
          </select>
          <button aria-pressed={!!frozen} onClick={() => freeze(frozen ? null : entries)}>
            {frozen ? 'Resume' : 'Pause'}
          </button>
          <button disabled={!lines.length} onClick={exportLog}>
            Export visible
          </button>
          <button
            onClick={() => {
              clear();
              freeze(null);
            }}
          >
            Clear console
          </button>
        </div>
        <div className="companion-row">
          <label>
            <input
              type="checkbox"
              checked={follow}
              onChange={(e) => setFollow(e.target.checked)}
            />{' '}
            Auto-scroll
          </label>
          <label>
            <input
              type="checkbox"
              checked={timestamps}
              onChange={(e) => setTimes(e.target.checked)}
            />{' '}
            Timestamps
          </label>
          {!readOnly && <label>
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />{' '}
            Save future commands on disk
          </label>}
        </div>
      </div>
      <div className="console-output" ref={output} tabIndex={0} role="region" aria-label="Server output">
        {!lines.length && (
          <div className="console-empty">
            {visible.length ? 'No matches.' : 'Waiting for server output.'}
          </div>
        )}
        {tail !== lines && <button onClick={()=>setFollow(false)}>Show {lines.length-tail.length} earlier lines and stop auto-scroll</button>}
        <LogLines lines={tail} timestamps={timestamps} />

      </div>
      {!readOnly && <>
      <div className="console-command">
        <span>&gt;</span>
        <input
          aria-label="Server command"
          value={input}
          disabled={busy}
          placeholder={
            live
              ? 'Command · ↑ and ↓ for history'
              : 'Prepare a command for next start'
          }
          maxLength={500}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              void send();
              return;
            }
            if (e.key === 'Tab' && input && !e.shiftKey) {
              const matches = suggestions.filter((s) => s.startsWith(input));
              if (matches.length === 1 && input !== matches[0]) {
                e.preventDefault();
                edit(matches[0]);
              }
            }
            if (!['ArrowUp', 'ArrowDown'].includes(e.key) || !history.length)
              return;
            e.preventDefault();
            if (position.current === -1) draft.current = input;
            position.current = Math.min(
              history.length - 1,
              Math.max(-1, position.current + (e.key === 'ArrowUp' ? 1 : -1)),
            );
            setInput(history[position.current] ?? draft.current);
          }}
        />
        <button
          className="primary-button"
          disabled={!live || busy || !input.trim()}
          onClick={send}
        >
          Send
        </button>
      </div>
      {message && (
        <div role="alert" className="detection-error">
          {message}
        </div>
      )}
      <details className="companion console-options">
        <summary>Saved commands, aliases and history</summary>
        <div className="companion-row">
          <input
            aria-label="Command name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name or alias"
            maxLength={80}
          />
          <button
            disabled={busy || !input.trim() || !name.trim()}
            onClick={() =>
              update(() =>
                window.doal.saveConsoleCommand(id, { name, command: input }),
              )
            }
          >
            Save command
          </button>
          <button
            disabled={busy || !input.trim() || !name.trim()}
            onClick={() =>
              update(() => window.doal.setConsoleAlias(id, name, input))
            }
          >
            Set alias
          </button>
          <button
            disabled={busy || !history.length}
            onClick={() => {
              if (
                window.confirm('Clear this server’s saved and session history?')
              )
                void update(async () => {
                  await window.doal.clearConsoleHistory(id);
                  setRecent([]);
                  position.current = -1;
                });
            }}
          >
            Clear history
          </button>
        </div>
        <p>
          Choose a command to review it before sending. Use Tab to complete a
          unique command prefix.
        </p>
        {library.saved.map((item) => (
          <div className="companion-row" key={item.id}>
            <button disabled={busy} onClick={() => edit(item.command)}>
              {item.name}
            </button>
            <button
              disabled={busy}
              onClick={() =>
                update(() => window.doal.deleteConsoleCommand(id, item.id))
              }
            >
              Remove
            </button>
          </div>
        ))}
        {Object.entries(library.aliases).map(([alias, value]) => (
          <div className="companion-row" key={alias}>
            <button disabled={busy} onClick={() => edit(value)}>
              :{alias}
            </button>
            <button
              disabled={busy}
              onClick={() =>
                update(() => window.doal.deleteConsoleAlias(id, alias))
              }
            >
              Remove alias
            </button>
          </div>
        ))}
        <select
          aria-label="History"
          value=""
          disabled={busy}
          onChange={(e) => edit(e.target.value)}
        >
          <option value="">Recall command</option>
          {history.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </details>
      </>}
    </div>
  );
}
