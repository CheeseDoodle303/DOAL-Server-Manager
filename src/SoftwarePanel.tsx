import { useEffect, useState } from 'react';

type Provider = Parameters<Window['doal']['getSoftwareVersions']>[0];
type Jar = Awaited<
  ReturnType<Window['doal']['getInstalledServerJars']>
>['jars'][number];

export default function SoftwarePanel({
  id,
  locked,
  onChange,
}: {
  id: string;
  locked: boolean;
  onChange: () => void;
}) {
  const [jars, setJars] = useState<Jar[]>([]);
  const [provider, setProvider] = useState<Provider>('vanilla');
  const [versions, setVersions] = useState<string[]>([]);
  const [selected, select] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const [activate,setActivate]=useState(false);
  const [recovery,setRecovery]=useState<Awaited<ReturnType<Window['doal']['softwareRecovery']>>>(null);
  useEffect(()=>{void window.doal.softwareRecovery(id).then(setRecovery).catch(e=>setMessage(String(e)));},[id,revision]);
  useEffect(() => {
    let active = true;
    window.doal
      .getInstalledServerJars(id)
      .then((result) => {
        if (!active) return;
        if (result.ok) setJars(result.jars);
        else setMessage(result.error ?? 'Unable to load JAR files.');
      })
      .catch((error) => {
        if (active) setMessage(String(error));
      });
    return () => {
      active = false;
    };
  }, [id, revision]);
  async function run(action: () => Promise<string>, update = false) {
    setBusy(true);
    setMessage('Working...');
    try {
      setMessage(await action());
      if (update) {
        refresh((n) => n + 1);
        onChange();
      }
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="companion">
      <h2>Server software</h2>
      <p>
        {locked
          ? 'Stop the server to make changes.'
          : 'Install alongside existing files. Switching startup JAR creates a full server backup. Restore that backup before reverting a world upgraded by newer software.'}
      </p>
      <div className="companion-row">
        <label>
          Provider{' '}
          <select
            disabled={busy}
            value={provider}
            onChange={(event) => {
              setProvider(event.target.value as Provider);
              setActivate(false);
              setVersions([]);
              select('');
              setMessage('');
            }}
          >
            <option value="vanilla">Vanilla</option>
            <option value="paper">Paper</option>
            <option value="purpur">Purpur</option>
            <option value="fabric">Fabric</option>
            <option value="forge">Forge</option>
            <option value="neoforge">NeoForge</option>
          </select>
        </label>
        <button
          disabled={busy}
          onClick={() =>
            run(async () => {
              const result = await window.doal.getSoftwareVersions(provider);
              if (!result.ok || !result.versions.length)
                throw Error(result.error ?? 'No versions available.');
              setVersions(result.versions);
              select('');
              return result.versions.length + ' versions from ' + result.source;
            })
          }
        >
          Load versions
        </button>
        {versions.length > 0 && (
          <>
            <select
              aria-label="Software version"
              disabled={busy}
              value={selected}
              onChange={(event) => select(event.target.value)}
            >
              <option value="">Choose version</option>
              {versions.map((version) => (
                <option key={version}>{version}</option>
              ))}
            </select>
            <button
              disabled={busy || locked || !selected}
              onClick={() =>
                run(async () => {
                  if(activate&&!window.confirm('Create a verified full backup, install and select this version? Upgrading a world may be irreversible without restoring the backup.'))return 'Upgrade cancelled.';
                  const result = await window.doal.installServerSoftware(
                    id,
                    provider,
                    selected, activate,
                  );
                  if (!result.ok) throw Error(result.error);
                  return (
                    'Installed ' +
                    result.fileName +
                    (result.message ? ' - ' + result.message : '') +
                    '. ' +
                    (result.checksumVerified
                      ? 'Checksum verified.'
                      : 'No provider checksum verified.') +
                    (result.javaVersion
                      ? ' Requires Java ' + result.javaVersion + '.'
                      : '')
                  );
                }, true)
              }
            >
              {activate?'Back up and upgrade':'Install version'}
            </button>
            {<label><input type="checkbox" checked={activate} disabled={busy||locked} onChange={e=>setActivate(e.target.checked)}/> Activate as upgrade (same provider; Forge/NeoForge require same Minecraft version)</label>}
          </>
        )}
      </div>
      <div role="status">{message}</div>
      {recovery&&<section className="account-card"><h3>Last software upgrade recovery</h3><p>{recovery.previous} → {recovery.next}</p><small>Backup {recovery.backup}. Restoring replaces matching files and worlds and creates another safety point.</small><button disabled={locked||busy} onClick={()=>void run(async()=>{if(!window.confirm('Restore the pre-upgrade backup and select the previous startup JAR?'))return 'Rollback cancelled.';const result=await window.doal.softwareRollback(id);if(!result.ok)throw Error(result.error);return 'Restored '+result.previous;},true)}>Rollback last upgrade</button></section>}
      <h3>Startup JAR</h3>
      {!jars.length && <p>No JAR files found in the server folder.</p>}
      {jars.map((jar) => (
        <div className="companion-row" key={jar.fileName}>
          <strong>{jar.fileName}</strong>
          <span>{(jar.sizeBytes / 1048576).toFixed(1)} MB</span>
          {jar.active ? (
            <span>Active</span>
          ) : (
            <button
              disabled={locked || busy}
              onClick={() =>
                run(async () => {
                  if (!window.confirm('Switch startup software? A full backup will be created first. Changing Minecraft versions can alter worlds and mods.')) return 'Switch cancelled.';
                  const result = await window.doal.setActiveServerJar(
                    id,
                    jar.fileName,
                  );
                  if (!result.ok) throw Error(result.error);
                  return 'Next launch will use ' + jar.fileName + '. Safety backup created.';
                }, true)
              }
            >
              Use at startup
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
