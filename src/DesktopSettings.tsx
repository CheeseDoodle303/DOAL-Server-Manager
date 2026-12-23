import { useState, useEffect } from 'react';
import type { DesktopState } from './desktop';
const updateInProgress = (status?: string) =>
  [
    'Checking for updates',
    'Downloading update',
    'Installing verified update',
  ].some((step) => step === status);
export default function DesktopSettings() {
  const [data, setData] = useState<DesktopState>();
  const [error, report] = useState('');
  const [access, setAccess] = useState('');
  const [busy, lock] = useState(false);
  async function run(
    action: Parameters<Window['doal']['desktop']>[0],
    next: DesktopState | string | undefined = data,
  ) {
    lock(true);
    report('');
    try {
      setData(await window.doal.desktop(action, next));
    } catch (e) {
      report(String(e));
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void run('get');
  }, []);
  useEffect(() => {
    if (!data?.feed || !updateInProgress(data.update)) return;
    const timer = setTimeout(() => void run('get'), 2500);
    return () => clearTimeout(timer);
  }, [data]);
  return (
    <section className="panel companion">
      <h3>DOAL Server Management {data?.version}</h3>
      {!data && !error && <p role="status">Loading application settings...</p>}
      {error && !data && (
        <button disabled={busy} onClick={() => run('get')}>
          Retry
        </button>
      )}
      {error && <div role="alert">{error}</div>}
      {data && (
        <>
          {(
            [
              ['tray', 'Close to system tray'],
              ['native', 'Windows desktop notifications'],
              ['startup', 'Launch at Windows sign-in'],
              ['updates', 'Check for updates on launch'],
            ] as const
          ).map(
            ([key, label]) =>
              (key !== 'startup' || data.packaged) &&
              (key !== 'updates' || data.feed) && (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={data[key]}
                    disabled={busy}
                    onChange={(e) =>
                      run('save', { ...data, [key]: e.target.checked })
                    }
                  />{' '}
                  {label}
                </label>
              ),
          )}
          <div className="companion-row">
            <button onClick={() => run('folder')} disabled={busy}>
              Application data
            </button>
            <button onClick={() => run('logs')} disabled={busy}>
              Diagnostic logs
            </button>
            <button disabled={busy} onClick={() => run('report')}>
              Export support report
            </button>
            {data.feed && (
              <button
                disabled={busy || updateInProgress(data.update)}
                onClick={() =>
                  data.ready
                    ? window.confirm('Apply the update and restart DOAL?') &&
                      run('apply')
                    : run('check')
                }
              >
                {data.ready
                  ? data.update === 'Ready to restart'
                    ? 'Restart DOAL'
                    : 'Install and restart'
                  : 'Check for updates'}
              </button>
            )}
          </div>
          <p>
            Reports contain versions, resource totals and activity flags. They
            exclude names, paths, logs and credentials.
          </p>
          {data.github && (
            <details>
              <summary>Private repository access</summary>
              <p>
                Public releases require no token. For a private repository, use
                a fine-grained token with Contents read access to this
                repository.
              </p>
              <div className="companion-row">
                {data.hasAccess ? (
                  <button
                    disabled={busy || updateInProgress(data.update)}
                    onClick={() => run('access', '')}
                  >
                    Remove GitHub access
                  </button>
                ) : (
                  <>
                    <label>
                      Private releases
                      <input
                        type="password"
                        autoComplete="off"
                        placeholder="Read-only GitHub token"
                        value={access}
                        onChange={(e) => setAccess(e.target.value)}
                      />
                    </label>
                    <button
                      disabled={
                        busy || updateInProgress(data.update) || !access.trim()
                      }
                      onClick={() => {
                        void run('access', access.trim());
                        setAccess('');
                      }}
                    >
                      Save update access
                    </button>
                  </>
                )}
              </div>
            </details>
          )}
          {data.message && <p role="status">{data.message}</p>}
          {!data.feed && (
            <p>
              {data.packaged
                ? 'This installation has no automatic update feed.'
                : 'Automatic updates are available in configured Windows installations.'}
            </p>
          )}
          {data.update && <p role="status">{data.update}</p>}
        </>
      )}
    </section>
  );
}
