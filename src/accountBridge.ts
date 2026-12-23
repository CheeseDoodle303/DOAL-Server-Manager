import { app, safeStorage } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { AccountStore } from '../account-security/sessions.cjs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { can, labels, roles, publicAccount } from '../account-security/accounts.cjs';
import type { Account, AccountDetails, AccountStatus } from './accountTypes';

let store: AccountStore | undefined;
let token: string | undefined;
let loaded = false;
let queue: Promise<unknown> = Promise.resolve();
const tokenPath = () => path.join(app.getPath('userData'), 'doal-login.enc');
const getStore = () => store ??= new AccountStore(path.join(app.getPath('userData'), 'accounts.json'));

function requireSecureStorage() {
  if (!safeStorage.isEncryptionAvailable() ||
      process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
    throw Error('Secure storage is unavailable. Unlock the system credential store and try again.');
}

async function loadToken() {
  if (loaded) return;
  const encrypted = await fs.readFile(tokenPath()).catch(error => {
    if (error.code === 'ENOENT') return undefined;
    throw Error('The saved sign-in could not be read.');
  });
  if (encrypted) {
    requireSecureStorage();
    try {
      token = safeStorage.decryptString(encrypted);
    } catch {
      throw Error('The saved sign-in could not be unlocked by this operating system account.');
    }
  }
  loaded = true;
}

async function clearToken() {
  token = undefined;
  await fs.rm(tokenPath(), { force: true });
}

async function saveToken(value: string) {
  const temporary = tokenPath() + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temporary, safeStorage.encryptString(value), { mode: 0o600, flag: 'wx' });
    await fs.rename(temporary, tokenPath());
    token = value;
  } catch {
    await getStore().logout(value);
    throw Error('DOAL could not save your encrypted sign-in. Try signing in again.');
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

export async function accountStatus(): Promise<AccountStatus> {
  const accounts: Account[] = await getStore().read();
  await loadToken();
  const account = currentAccount();
  if (token && !account) await clearToken();
  return { initialized: accounts.length > 0, account: accounts.find(user => user.id === account?.id) as Account ?? null };
}

export function currentAccount(): Account | null {
  return store?.current(token) ?? null;
}

// Remote authentication uses the same account database, but never replaces the local sign-in token.
const remoteScope = new AsyncLocalStorage<() => Account | null>();
export const withRemoteAccount = <T>(get: () => Account | null, run: () => T) => remoteScope.run(get, run);
export const remoteAccounts = {
  login: (name: string, password: string, remember = false) => getStore().loginRemote(name, password, remember),
  load: () => getStore().read(),
  current: (value: string): Account | null => { const user = getStore().current(value); return user ? publicAccount(user) as Account : null; },
  logout: (value: string) => getStore().logout(value),
  audit: (actor: Account, action: string, target: string, serverId?: string) => getStore().record(actor, action, target, serverId),
};
export function captureAccountSession() {
  const remote = remoteScope.getStore();
  if (remote) return remote;
  const captured = token;
  return () => captured && captured === token ? currentAccount() : null;
}

export const allowed = (account: Account, permission: string, id?: string) => can(account, permission, id);
export const recordServerAction = (actor: Account, serverId: string, action: string, target?: string) =>
  getStore().record(actor, action, target, serverId);

export function accountAction(action: unknown, data: unknown, validServers: () => Promise<{ id: string }[]>) {
  const job = queue.then(() => execute(action, data, validServers));
  queue = job.catch(() => {});
  return job;
}

async function execute(action: unknown, input: unknown, validServers: () => Promise<{ id: string }[]>) {
  if (typeof action !== 'string' || input != null && (typeof input !== 'object' || Array.isArray(input)))
    throw Error('Invalid account request.');
  const data = (input ?? {}) as Record<string, unknown>;
  const string = (key: string) => {
    const value = data[key];
    if (typeof value !== 'string' || value.length > 256) throw Error('Invalid account details.');
    return value;
  };
  const s = getStore();
  // Permit recovery if the operating system can no longer decrypt the saved token.
  if (action === 'forget-signin') {
    try {
      await loadToken();
      throw Error('Only a saved sign-in that cannot be unlocked can be cleared here.');
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('could not be unlocked')) throw error;
    }
    await clearToken();
    loaded = true;
    return accountStatus();
  }
  const status = await accountStatus();
  if (action === 'status') return status;
  if (action === 'bootstrap' || action === 'login' || action === 'redeem') {
    if (status.account) throw Error('Sign out first.');
    requireSecureStorage();
    const name = string('name');
    const password = string('password');
    const result = action === 'bootstrap' ? await s.bootstrap(name, password, true)
      : action === 'redeem' ? await s.redeem(name, string('code'), password)
        : await s.login(name, password);
    if (!('token' in result)) throw Error('Sign-in failed.');
    await saveToken(result.token);
    return accountStatus();
  }
  if (!status.account || !token) throw Error('Sign in to continue.');
  if (action === 'repository-history') {
    const serverId = string('serverId');
    if (!allowed(status.account,'view',serverId)||!allowed(status.account,'repository-read',serverId))throw Error('Access denied.');
    return s.serverRepositoryHistory(token,serverId);
  }
  if (action === 'details') {
    const details = await s.details(token);
    return { ...details, roles, labels } as AccountDetails;
  }
  if (action === 'server-role-details' || action === 'server-role-action') {
    if (status.account.role !== 'owner') throw Error('Owner account required.');
    const serverId = string('serverId');
    if (!(await validServers()).some(server => server.id === serverId)) throw Error('Unknown server.');
    return action === 'server-role-details' ? s.serverRoleDetails(token, serverId) : s.serverRoleAction(token, serverId, string('operation'), data);
  }
  if (action === 'server-permissions') {
    if (status.account.role !== 'owner') throw Error('Owner account required.');
    const serverId = string('serverId');
    if (!(await validServers()).some(server => server.id === serverId)) throw Error('Unknown server.');
    const details = await s.details(token);
    const target = (details.accounts as Account[]).find(account => account.id === string('id'));
    if (!target || target.role === 'owner') throw Error('Choose a non-owner account.');
    if (typeof data.assigned !== 'boolean' || !Array.isArray(data.grants) || data.grants.some(grant => typeof grant !== 'string' || !Object.hasOwn(labels, grant))) throw Error('Invalid server grants.');
    await s.serverRoleAction(token, serverId, 'direct-grants', data);
    return accountStatus();
  }
  if (action === 'logout') await s.logout(token);
  else if (action === 'password') await s.password(token, string('current'), string('password'));
  else if (action === 'revoke') await s.revokeAccountSessions(token, string('id'));
  else if (action === 'revoke-session') await s.revokeSession(token, string('id'));
  else if (action === 'delete') await s.remove(token, string('id'), string('password'));
  else if (action === 'profile') await s.edit(token, status.account.id, { name: string('name') });
  else if (action === 'add' || action === 'invite' || action === 'edit') {
    if (status.account.role !== 'owner') throw Error('Owner account required.');
    if (data.role === 'owner') throw Error('The owner role is reserved for the first account.');
    if (action === 'edit') {
      const target = (await s.details(token)).accounts.find((user: Account)=>user.id===string('id'));
      if(!target || target.role==='owner')throw Error('Choose a non-owner account.');
      await s.edit(token, target.id, { name: string('name'), role: target.role, serverIds: target.serverIds, permissions: target.permissions, disabled: data.disabled });
    } else {
      const result = await s.add(token, string('name'), action === 'add' ? string('password') : '', 'viewer',
        [], {}, action === 'invite');
      return { ...status, code: result.code };
    }
  } else {
    throw Error('Unknown account action.');
  }
  return accountStatus();
}
