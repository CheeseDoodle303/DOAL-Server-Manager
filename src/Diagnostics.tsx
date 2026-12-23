import { useEffect, useMemo, useState } from 'react';
import { diagnoseLog } from './logDiagnostics';

type Log = Awaited<
  ReturnType<Window['doal']['getServerCrashLogs']>
>['logs'][number];
export default function Diagnostics({
  id,
  status,
}: {
  id: string;
  status: ServerRuntimeStatus;
}) {
  const [open, setOpen] = useState(false);
  const [revision, refresh] = useState(0);
  const [logs, setLogs] = useState<Log[]>([]);
  const [selected, select] = useState('');
  const [text, setText] = useState('');
  const findings = useMemo(() => text ? diagnoseLog(text) : [], [text]);
  const [message, report] = useState('');
  const [processInfo, describe] = useState('');
  useEffect(() => {
    if (!open) return;
    let active = true;
    report('Reading logs...');
    Promise.all([
      window.doal.getServerCrashLogs(id),
      window.doal.getServerProcessDetails(id),
    ])
      .then(([list, process]) => {
        if (!active) return;
        if (!list.ok) throw Error(list.error);
        describe(
          process.pid
            ? 'Process ' +
                process.pid +
                ' · Uptime ' +
                process.status?.uptimeSeconds +
                ' s'
            : '',
        );
        setLogs(list.logs);
        report(list.logs.length ? '' : 'No logs or crash reports found.');
      })
      .catch((e) => {
        if (active) report(String(e));
      });
    return () => {
      active = false;
    };
  }, [open, revision, id, status.state]);
  useEffect(() => {
    setText('');
    if (!open || !selected) return;
    let active = true;
    window.doal
      .readServerDiagnosticLog(id, selected)
      .then((result) => {
        if (!active) return;
        if (!result.ok) throw Error(result.error);
        setText(
          (result.truncated ? 'Showing the end of this log.\n' : '') +
            (result.content || 'Empty log.'),
        );
      })
      .catch((error) => {
        if (active) setText(String(error));
      });
    return () => {
      active = false;
    };
  }, [id, selected, revision, open]);
  return (
    <details
      className="companion console-options"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        Historical logs and crash reports
        {status.error ? ' · ' + status.error : ''}
      </summary>
      {open && (
        <>
          <div className="companion-row">
            <select
              aria-label="Diagnostic log"
              value={selected}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">Choose a log</option>
              {logs.map((log) => (
                <option key={log.relativePath} value={log.relativePath}>
                  {log.relativePath} ·{' '}
                  {new Date(log.modifiedAt).toLocaleString()}
                </option>
              ))}
            </select>
            <button onClick={() => refresh((n) => n + 1)}>Refresh logs</button>
            <span role="status">{message || processInfo}</span>
          </div>
          {/UnsupportedClassVersionError|compiled by a more recent version/i.test(
            text,
          ) && <p>Choose a newer Java installation under Launch settings.</p>}
          {/address already in use|failed to bind to port/i.test(text) && (
            <p>
              Check whether another server already uses this port before
              changing server.properties.
            </p>
          )}
          {/OutOfMemoryError/i.test(text) && (
            <p>Check available system memory and the maximum heap setting.</p>
          )}
          {findings.length>0&&<section className="ops-card"><strong>Diagnostic findings (pattern-based)</strong>{findings.map(f=><div key={f.title}><strong>{f.title}</strong><p>{f.advice}</p></div>)}<small>These are possible causes, not proof. No files or settings are modified.</small></section>}
          {text && <pre tabIndex={0} aria-label="Diagnostic log contents" className="diagnostic-text">{text}</pre>}
        </>
      )}
    </details>
  );
}
