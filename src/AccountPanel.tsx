import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { KeyRound, ShieldCheck, UserPlus, Users } from 'lucide-react';
import type { Account, AccountDetails, AccountRole, AccountStatus, Access } from './accountTypes';
import './accounts.css';

type Reply = AccountStatus & { code?: string };
type Run = (action: string, data?: Record<string, unknown>) => Promise<boolean>;
const roleName = (role: string) => role.charAt(0).toUpperCase() + role.slice(1);
const timestamp = (at: number | null) => at ? new Date(at).toLocaleString() : 'Before this update';
const errorText = (error: unknown) => String(error instanceof Error ? error.message : error)
  .replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
const call = (action: string, data?: Record<string, unknown>) => window.doal.accountAction(action, data) as Promise<Reply>;

export function useSignIn() {
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  useEffect(() => {
    let active = true;
    void call('status').then(result => {
      if (active) setStatus(result);
    }).catch(error => {
      if (active) setError(errorText(error));
    });
    return () => { active = false; };
  }, []);
  const run: Run = async (action, data) => {
    setBusy(true);
    setError('');
    try {
      const result = await call(action, data);
      setStatus(result);
      setCode(result.code ?? '');
      return true;
    } catch (error) {
      setError(errorText(error));
      if (action === 'bootstrap') {
        await call('status').then(setStatus).catch(() => {});
      }
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { status, error, busy, code, setCode, run };
}
type SignIn = ReturnType<typeof useSignIn>;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="account-field"><span>{label}</span>{children}</label>;
}

function Password({ name = 'password', fresh = false }: { name?: string; fresh?: boolean }) {
  return <input name={name} type="password" autoComplete={fresh ? 'new-password' : 'current-password'}
    minLength={fresh ? 12 : undefined} maxLength={256} required />;
}

export function AccountWelcome({ auth,remoteEntry }: { auth: SignIn;remoteEntry: React.ReactNode }) {
  const [invited, setInvited] = useState(false);
  const setup = auth.status?.initialized === false;
  const action = setup ? 'bootstrap' : invited ? 'redeem' : 'login';
  return (
    <main className="account-welcome">
      <section className="account-card doal-accounts" aria-labelledby="signin-title">
        <div className="empty-icon"><ShieldCheck size={24} /></div>
        <h1 id="signin-title">{setup ? 'Set up DOAL' : invited ? 'Accept invitation' : 'Sign in to DOAL'}</h1>
        {setup && <p>Create a local owner account to manage servers and invite other people. You can add an existing server folder or create a new server after setup.</p>}
        {invited && <p>Enter the username and invitation code your owner shared with you.</p>}
        {auth.error && <p role="alert">{auth.error}</p>}
        {!auth.status ? (
          auth.error ? <div className="account-actions">
            <button className="secondary-button" disabled={auth.busy} onClick={() => void auth.run('status')}>Retry</button>
            {auth.error.includes('could not be unlocked') && <button className="secondary-button" disabled={auth.busy}
              onClick={() => void auth.run('forget-signin')}>Clear saved sign-in</button>}
          </div> : <p role="status">Loading account status…</p>
        ) : (
          <>
            <form key={action} className="account-form" onSubmit={event => {
              event.preventDefault();
              void auth.run(action, Object.fromEntries(new FormData(event.currentTarget)));
            }}>
              <Field label="Username"><input autoFocus name="name" autoComplete="username" required maxLength={80} /></Field>
              {invited && <Field label="Invitation code"><input name="code" autoComplete="off" required minLength={64} maxLength={64} /></Field>}
              <Field label={setup || invited ? 'Choose a password' : 'Password'}><Password fresh={setup || invited} /></Field>
              {(setup || invited) && <small>Use at least 12 characters.</small>}
              <button className="primary-button" disabled={auth.busy}>{auth.busy ? 'Working…' : setup ? 'Create owner account' : invited ? 'Activate account' : 'Sign in'}</button>
            </form>
            {!setup && <button className="secondary-button" disabled={auth.busy}
              onClick={() => setInvited(!invited)}>{invited ? 'Back to sign in' : 'I have an invitation'}</button>}
          </>
        )}
      </section>
      {remoteEntry}
    </main>
  );
}

type Editor = { mode: 'add' | 'invite' } | { mode: 'edit'; account: Account };
type Save = (action: string, data?: Record<string, unknown>) => Promise<boolean>;

function AccountEditor({ editor, details, servers, busy, save, close }: {
  editor: Editor;
  details: AccountDetails;
  servers: ManagedServer[];
  busy: boolean;
  save: Save;
  close: () => void;
}) {
  const existing = editor.mode === 'edit' ? editor.account : null;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await save(editor.mode, {
      id: existing?.id,
      name: form.get('name'),
      password: form.get('password'),
      disabled: form.has('disabled'),
      role: existing?.role ?? 'viewer',
      serverIds: existing?.serverIds ?? [],
      permissions: existing?.permissions ?? {},
    })) close();
  }
  return (
    <form className="account-card account-form" onSubmit={event => void submit(event)}>
      <h3>{editor.mode === 'edit' ? 'Edit account' : editor.mode === 'invite' ? 'Invite someone' : 'Create account'}</h3>
      <Field label="Username"><input name="name" defaultValue={existing?.name} required maxLength={80} /></Field>
      {editor.mode === 'add' && <Field label="Password"><Password fresh /></Field>}
      <p>Manage server access from the Permissions tab inside each server.</p>
      {existing && <label><input name="disabled" type="checkbox" defaultChecked={existing.disabled} /> Disable account and revoke sessions</label>}
      <div className="account-actions">
        <button className="primary-button" disabled={busy}>{existing ? 'Save account' : editor.mode === 'invite' ? 'Generate invitation' : 'Create account'}</button>
        <button type="button" className="secondary-button" onClick={close}>Cancel</button>
      </div>
    </form>
  );
}

export default function AccountPanel({ account, auth, servers }: {
  account: Account; auth: SignIn; servers: ManagedServer[];
}) {
  const [details, setDetails] = useState<AccountDetails | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [deleting, setDeleting] = useState<Account | null>(null);
  const [tab, setTab] = useState('Profile');
  const owner = account.role === 'owner';
  const refresh = () => (window.doal.accountAction('details') as Promise<AccountDetails>)
    .then(setDetails).catch(error => setError(errorText(error)));
  useEffect(() => { void refresh(); }, [account.id]);
  const save: Save = async (action, data) => {
    setError('');
    setNotice('');
    if (!await auth.run(action, data)) return false;
    if (action !== 'password' && !(action === 'revoke-session' && details?.sessions.find(s => s.id === data?.['id'])?.current) &&
        !(action === 'revoke' && data?.['id'] === account.id)) {
      await refresh();
      setNotice('Changes saved.');
    }
    return true;
  };
  const tabs = ['Profile', ...(owner ? ['People'] : []), 'Sessions', 'Activity'];
  return (
    <section className="doal-accounts" aria-labelledby="accounts-title">
      <header className="account-heading"><div><h1 id="accounts-title">Accounts</h1><p>{account.name} · {roleName(account.role)}</p></div></header>
      <nav className="account-tabs" aria-label="Account sections">{tabs.map(item =>
        <button key={item} className="secondary-button" aria-pressed={tab === item} onClick={() => { setTab(item); setNotice(''); }}>{item}</button>)}</nav>
      {(error || auth.error) && <p role="alert">{error || auth.error}</p>}
      {notice && <p role="status">{notice}</p>}
      {tab === 'Profile' && <div className="account-profile">
        <form key={account.name} className="account-card account-form" onSubmit={event => {
          event.preventDefault();
          void save('profile', Object.fromEntries(new FormData(event.currentTarget)));
        }}>
          <h2>Profile</h2>
          <Field label="Username"><input name="name" defaultValue={account.name} maxLength={80} required autoComplete="username" /></Field>
          <button className="primary-button" disabled={auth.busy}>Save profile</button>
        </form>
        <form className="account-card account-form" onSubmit={event => {
          event.preventDefault();
          void save('password', Object.fromEntries(new FormData(event.currentTarget)));
        }}>
          <h2><KeyRound size={16} /> Change password</h2>
          <p>Changing your password signs you out of all sessions.</p>
          <Field label="Current password"><Password name="current" /></Field>
          <Field label="New password"><Password fresh /></Field>
          <button className="primary-button" disabled={auth.busy}>Change password</button>
        </form>
      </div>}
      {tab === 'People' && owner && details && <div className="account-card">
        <div className="account-heading"><h2><Users size={17} /> People</h2><div className="account-actions">
          <button className="secondary-button" disabled={auth.busy} onClick={() => { auth.setCode(''); setDeleting(null); setEditor({ mode: 'invite' }); }}><UserPlus size={15} /> Invite</button>
          <button className="primary-button" disabled={auth.busy} onClick={() => { auth.setCode(''); setDeleting(null); setEditor({ mode: 'add' }); }}>Create account</button>
        </div></div>
        {auth.code && <div className="account-card account-invite"><Field label="Invitation code">
          <input readOnly value={auth.code} onFocus={event => event.currentTarget.select()} /></Field>
          <p>Share this code and the username privately. This code expires in seven days.</p>
          <button className="secondary-button" onClick={() => auth.setCode('')}>Dismiss code</button>
        </div>}
        {editor && <AccountEditor key={editor.mode === 'edit' ? editor.account.id : editor.mode} editor={editor}
          details={details} servers={servers} busy={auth.busy} save={save} close={() => setEditor(null)} />}
        {deleting && <form className="account-card account-form" onSubmit={event => {
          event.preventDefault();
          const data = Object.fromEntries(new FormData(event.currentTarget));
          void save('delete', { ...data, id: deleting.id }).then(done => { if (done) setDeleting(null); });
        }}>
          <h3>Delete {deleting.name}?</h3>
          <p>This permanently deletes the account and revokes its sessions. Account activity remains in the audit history.</p>
          <Field label="Owner password"><Password /></Field>
          <div className="account-actions"><button className="secondary-button account-danger" disabled={auth.busy}>Delete account</button>
            <button type="button" className="secondary-button" onClick={() => setDeleting(null)}>Cancel</button></div>
        </form>}
        {details.accounts.map(user => <div className="account-row" key={user.id}>
          <div><strong>{user.name}</strong><small>{roleName(user.role)} · {user.disabled ? 'Disabled' : user.pending ? 'Invited' : 'Active'}</small></div>
          {user.role !== 'owner' && <div className="account-actions">
            <button className="secondary-button" disabled={auth.busy} aria-label={'Edit ' + user.name}
              onClick={() => { setDeleting(null); setEditor({ mode: 'edit', account: user }); }}>Edit</button>
            <button className="secondary-button account-danger" disabled={auth.busy} aria-label={'Delete ' + user.name}
              onClick={() => { setEditor(null); setDeleting(user); }}>Delete</button>
          </div>}
        </div>)}
      </div>}
      {tab === 'Sessions' && details && <div className="account-card">
        <div className="account-heading"><h2>Active sessions</h2><button className="secondary-button" disabled={auth.busy}
          onClick={() => { if (window.confirm('Sign out of all your sessions?')) void save('revoke', { id: account.id }); }}>Revoke all my sessions</button></div>
        {details.sessions.length === 0 && <p>No active sessions.</p>}
        {details.sessions.map(session => <div className="account-row" key={session.id}>
          <div><strong>{details.accounts.find(user => user.id === session.accountId)?.name ?? 'Account'}</strong>
            <small>{session.current ? 'This session · ' : ''}{timestamp(session.createdAt)}</small></div>
          <button className="secondary-button" disabled={auth.busy} onClick={() => {
            if (window.confirm(session.current ? 'Revoke this session and sign out?' : 'Revoke this session?'))
              void save('revoke-session', { id: session.id });
          }}>Revoke</button>
        </div>)}
      </div>}
      {tab === 'Activity' && details && <div className="account-card">
        <h2>Recent activity</h2>
        {details.audit.length === 0 && <p>No activity available.</p>}
        {details.audit.map(entry => <div className="account-row" key={entry.id}>
          <div><strong>{entry.action}</strong><small>{[entry.actor, entry.target && entry.target !== entry.actor ? entry.target : '',
            servers.find(server => server.id === entry.serverId)?.name].filter(Boolean).join(' · ')}</small></div>
          <small>{timestamp(entry.at)}</small>
        </div>)}
      </div>}
      {tab !== 'Profile' && !details && !error && <p role="status">Loading account details…</p>}
    </section>
  );
}
