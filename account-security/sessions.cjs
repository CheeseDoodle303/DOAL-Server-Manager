'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomBytes, randomUUID, createHash } = require('node:crypto');
const { accountRecord, hash, verify, publicAccount, can, roles, delegable } = require('./accounts.cjs');

const digest = value => createHash('sha256').update(value).digest('hex');
const isToken = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const denied = () => Object.assign(Error('Sign in to continue.'), { code: 'UNAUTHORIZED' });

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

class AccountStore {
  constructor(file) {
    this.file = file;
    this.queue = Promise.resolve();
    this.failures = new Map();
  }

  async load() {
    this.loading ??= (async () => {
      const saved = await readJson(this.file, []);
      if (Array.isArray(saved)) {
        const old = await readJson(this.file + '.sessions', {});
        return {
          version: 1, accounts: saved, audit: [],
          sessions: Object.fromEntries(Object.entries(old).map(([key, session]) =>
            [key, { id: randomUUID(), accountId: session.id, credential: session.credential, createdAt: null }])),
        };
      }
      if (saved?.version !== 1 || !Array.isArray(saved.accounts) || !Array.isArray(saved.audit) ||
          !saved.sessions || typeof saved.sessions !== 'object' || Array.isArray(saved.sessions))
        throw Error('The DOAL account database could not be read.');
      return saved;
    })().then(state => (this.state = state)).catch(error => {
      this.loading = undefined;
      throw error;
    });
    await this.loading;
    return this.state;
  }

  async read() {
    return (await this.load()).accounts.map(publicAccount);
  }

  mutate(update) {
    const job = this.queue.then(async () => {
      const state = structuredClone(await this.load());
      const result = await update(state);
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      const temporary = this.file + '.' + randomUUID() + '.tmp';
      try {
        await fs.writeFile(temporary, JSON.stringify(state), { mode: 0o600, flag: 'wx' });
        await fs.rename(temporary, this.file);
        this.state = state;
      } finally {
        await fs.rm(temporary, { force: true });
      }
      return result;
    });
    this.queue = job.catch(() => {});
    return job;
  }

  audit(state, actor, action, target, serverId) {
    state.audit.push({ id: randomUUID(), at: Date.now(), actor: actor.name, actorId: actor.id, action, target, serverId });
    if (state.audit.length > 1000) state.audit.splice(0, state.audit.length - 1000);
  }

  addSession(state, account, kind, remember = false) {
    for (const [key, session] of Object.entries(state.sessions)) {
      if (session.kind === 'remote' && (!Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now())) delete state.sessions[key];
    }
    if (Object.keys(state.sessions).length >= 1000) throw Error('Session limit reached.');
    const token = randomBytes(32).toString('hex');
    state.sessions[digest(token)] = {
      id: randomUUID(), accountId: account.id, credential: digest(account.passwordHash), createdAt: Date.now(),
      ...(kind === 'remote' ? { kind, expiresAt: Date.now() + (remember === true ? 180 * 86400000 : 12 * 3600000) } : {}),
    };
    return { token, account: publicAccount(account) };
  }

  current(token, state = this.state) {
    const session = isToken(token) && state?.sessions[digest(token)];
    if (!session || session.kind === 'remote' && (!Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now())) return null;
    const account = state.accounts.find(user => user.id === session.accountId);
    return account && !account.disabled && !account.invite && Object.hasOwn(roles, account.role) &&
      typeof account.passwordHash === 'string' &&
      digest(account.passwordHash) === session.credential ? account : null;
  }

  async authenticate(token) {
    const account = this.current(token, await this.load());
    if (!account) throw denied();
    return account;
  }

  async authorize(token, permission, serverId) {
    return can(await this.authenticate(token), permission, serverId);
  }

  bootstrap(name, password, signIn = false) {
    return this.mutate(async state => {
      if (state.accounts.length) throw Error('An owner account already exists.');
      const owner = { ...accountRecord(name, 'owner', [], {}), passwordHash: await hash(password) };
      state.accounts.push(owner);
      this.audit(state, owner, 'Owner created', owner.name);
      return signIn ? this.addSession(state, owner) : publicAccount(owner);
    });
  }

  checkFailures(key) {
    const now = Date.now();
    for (const [id, entry] of this.failures) {
      if (entry.until <= now) this.failures.delete(id);
    }
    const entry = this.failures.get(key);
    if (this.failures.size >= 1000 && !entry || entry?.count >= 5)
      throw Error('Too many attempts. Try again in a minute.');
    return () => this.failures.set(key, { count: (entry?.count ?? 0) + 1, until: now + 60000 });
  }

  login(name, password) {
    return this.signIn(name, password);
  }

  loginRemote(name, password, remember = false) {
    return this.signIn(name, password, undefined, 'remote', remember);
  }

  redeem(name, code, password) {
    return this.signIn(name, password, code);
  }

  signIn(name, password, code, kind, remember = false) {
    return this.mutate(async state => {
      if (typeof name !== 'string' || name.length > 80) throw Error('Invalid credentials.');
      const key = name.trim().toLowerCase();
      const fail = this.checkFailures(key);
      const account = state.accounts.find(user => user.name.toLowerCase() === key);
      const permitted = account && !account.disabled && (code === undefined
        ? !account.invite && await verify(password, account.passwordHash)
        : isToken(code) && account.invite?.digest === digest(code) && account.invite.expiresAt > Date.now());
      if (!permitted) {
        fail();
        throw Error('Invalid credentials or invitation.');
      }
      if (code !== undefined) {
        account.passwordHash = await hash(password);
        delete account.invite;
        this.audit(state, account, 'Invitation accepted', account.name);
      }
      this.failures.delete(key);
      this.audit(state, account, kind === 'remote' ? 'Remote account authenticated' : 'Signed in', account.name);
      return this.addSession(state, account, kind, remember);
    });
  }

  logout(token) {
    return this.mutate(state => {
      const account = this.current(token, state);
      if (account) this.audit(state, account, 'Signed out', account.name);
      if (isToken(token)) delete state.sessions[digest(token)];
    });
  }

  requireOwner(token, state) {
    const actor = this.current(token, state);
    if (!actor || actor.role !== 'owner') throw Error('Owner account required.');
    return actor;
  }

  requireUnique(state, name, id) {
    if (state.accounts.some(user => user.id !== id && user.name.toLowerCase() === name.toLowerCase()))
      throw Error('That username is already in use.');
  }

  add(token, name, password, role, ids, permissions = {}, invite = false) {
    return this.mutate(async state => {
      const actor = this.requireOwner(token, state);
      if (role === 'owner') throw Error('The owner role is reserved for the first account.');
      const account = accountRecord(name, role, ids, permissions);
      this.requireUnique(state, account.name);
      const code = invite ? randomBytes(32).toString('hex') : undefined;
      if (code) {
        account.invite = { digest: digest(code), expiresAt: Date.now() + 7 * 86400000 };
      } else {
        account.passwordHash = await hash(password);
      }
      state.accounts.push(account);
      this.audit(state, actor, invite ? 'Invitation created' : 'Account created', account.name);
      return { account: publicAccount(account), code };
    });
  }

  clearSessions(state, id) {
    for (const [key, session] of Object.entries(state.sessions)) {
      if (session.accountId === id) delete state.sessions[key];
    }
  }

  edit(token, id, change) {
    return this.mutate(state => {
      const actor = this.current(token, state);
      const account = state.accounts.find(user => user.id === id);
      if (!actor || !account || actor.id !== id && actor.role !== 'owner') throw Error('Access denied.');
      const settings = Object.hasOwn(change, 'role');
      if (settings && (actor.role !== 'owner' || account.role === 'owner' || change.role === 'owner' ||
          typeof change.disabled !== 'boolean')) throw Error('Account settings cannot be changed.');
      const next = accountRecord(change.name, settings ? change.role : account.role,
        settings ? change.serverIds : account.serverIds, settings ? change.permissions : account.permissions ?? {});
      this.requireUnique(state, next.name, id);
      account.name = next.name;
      if (settings) {
        Object.assign(account, { role: next.role, serverIds: next.serverIds, permissions: next.permissions, disabled: change.disabled });
        if (account.disabled) this.clearSessions(state, id);
      }
      this.audit(state, actor, settings ? account.disabled ? 'Account disabled' : 'Account settings updated' : 'Profile updated', account.name);
      return publicAccount(account);
    });
  }

  // Role definitions and assignments are saved in the same atomic transaction as effective grants.
  // Authorization continues to use the existing materialized permission maps (including legacy accounts).
  async serverRoleDetails(token, serverId) {
    const state = await this.load();
    this.requireOwner(token, state);
    return structuredClone(state.serverRoles?.[serverId] ?? { roles: [], links: {} });
  }

  serverRoleAction(token, serverId, action, data) {
    return this.mutate(state => {
      const actor = this.requireOwner(token, state);
      if (typeof serverId !== 'string' || !serverId || serverId.length > 128 || ['__proto__','constructor','prototype'].includes(serverId)) throw Error('Invalid server.');
      state.serverRoles ??= {};
      const scope = state.serverRoles[serverId] ??= { roles: [], links: {} };
      const validate = grants => {
        if (!Array.isArray(grants) || grants.length > delegable.length || grants.some(g=>!delegable.includes(g)) || !grants.includes('view')) throw Error('Role must include View server and only known permissions.');
        return [...new Set(grants)];
      };
      const user = id => {
        const target = state.accounts.find(a=>a.id===id && a.role!=='owner');
        if (!target) throw Error('Choose a non-owner account.');
        return target;
      };
      const apply = (target, role, overrides = null) => {
        if (!target.serverIds.includes(serverId)) target.serverIds.push(serverId);
        target.permissions ??= {};
        target.permissions[serverId] = overrides ?? [...role.grants];
      };
      if(action==='save-role') {
        if(typeof data.name!=='string'||!data.name.trim()||data.name.length>60||/[\x00-\x1f]/.test(data.name))throw Error('Invalid role name.');
        const name=data.name.trim(),grants=validate(data.grants);
        let role=scope.roles.find(r=>r.id===data.roleId);
        if(data.roleId&&!role)throw Error('Role not found.');
        if(scope.roles.some(r=>r.id!==role?.id&&r.name.toLowerCase()===name.toLowerCase()))throw Error('Role name already exists.');
        if(role){role.name=name;role.grants=grants;}else{if(scope.roles.length>=100)throw Error('Role limit reached.');role={id:randomUUID(),name,grants};scope.roles.push(role);}
        for(const [id,link] of Object.entries(scope.links))if(link.roleId===role.id){const target=state.accounts.find(a=>a.id===id&&a.role!=='owner');if(target&&target.serverIds.includes(serverId))apply(target,role,link.overrides);}
        this.audit(state,actor,'Server role saved',name,serverId);
      }else if(action==='delete-role'){
        if(Object.values(scope.links).some(link=>link.roleId===data.roleId))throw Error('Unassign the role from all accounts before deleting it.');
        scope.roles=scope.roles.filter(r=>r.id!==data.roleId);this.audit(state,actor,'Server role deleted',data.roleId,serverId);
      }else if(action==='assign-role'){
        const target=user(data.id),role=scope.roles.find(r=>r.id===data.roleId);if(!role)throw Error('Role not found.');
        const overrides=data.overrides==null?null:validate(data.overrides);scope.links[target.id]={roleId:role.id,overrides};apply(target,role,overrides);this.audit(state,actor,'Server role assigned',target.name,serverId);
      }else if(action==='direct-grants'){
        const target=user(data.id);if(typeof data.assigned!=='boolean')throw Error('Invalid assignment.');
        delete scope.links[target.id];target.permissions??={};target.serverIds=target.serverIds.filter(id=>id!==serverId);
        if(data.assigned){target.serverIds.push(serverId);target.permissions[serverId]=validate(data.grants);}else delete target.permissions[serverId];
        this.audit(state,actor,'Server permissions changed',target.name,serverId);
      }else throw Error('Unknown server role operation.');
      return structuredClone(scope);
    });
  }

  password(token, current, next) {
    return this.mutate(async state => {
      const actor = this.current(token, state);
      if (!actor) throw denied();
      const fail = this.checkFailures('password:' + actor.id);
      if (!await verify(current, actor.passwordHash)) {
        fail();
        throw Error('Current password is incorrect.');
      }
      actor.passwordHash = await hash(next);
      this.failures.delete('password:' + actor.id);
      this.clearSessions(state, actor.id);
      this.audit(state, actor, 'Password changed', actor.name);
    });
  }

  remove(token, id, password) {
    return this.mutate(async state => {
      const actor = this.requireOwner(token, state);
      const account = state.accounts.find(user => user.id === id);
      if (!account || account.role === 'owner') throw Error('This account cannot be deleted.');
      const fail = this.checkFailures('password:' + actor.id);
      if (!await verify(password, actor.passwordHash)) {
        fail();
        throw Error('Owner password is incorrect.');
      }
      this.failures.delete('password:' + actor.id);
      state.accounts.splice(state.accounts.indexOf(account), 1);
      for(const scope of Object.values(state.serverRoles??{}))delete scope.links[id];
      this.clearSessions(state, id);
      this.audit(state, actor, 'Account deleted', account.name);
    });
  }

  revokeAccountSessions(token, id) {
    return this.mutate(state => {
      const actor = this.current(token, state);
      const target = state.accounts.find(user => user.id === id);
      if (!actor || !target || actor.id !== id && actor.role !== 'owner') throw Error('Access denied.');
      this.clearSessions(state, id);
      this.audit(state, actor, 'All sessions revoked', target.name);
    });
  }

  revokeSession(token, id) {
    return this.mutate(state => {
      const actor = this.current(token, state);
      const match = Object.entries(state.sessions).find(([, session]) => session.id === id);
      if (!actor || !match || actor.id !== match[1].accountId && actor.role !== 'owner') throw Error('Access denied.');
      delete state.sessions[match[0]];
      this.audit(state, actor, 'Session revoked', state.accounts.find(user => user.id === match[1].accountId)?.name);
    });
  }

  async serverRepositoryHistory(token,serverId) {
    const state=await this.load();const actor=this.current(token,state);
    if(!actor||!can(actor,'view',serverId)||!can(actor,'repository-read',serverId))throw Error('Access denied.');
    return state.audit.filter(e=>e.serverId===serverId&&['repository install','repository update'].includes(e.action)).slice(-100).reverse().map(({actorId,...entry})=>entry);
  }

  async details(token) {
    const state = await this.load();
    const actor = this.current(token, state);
    if (!actor) throw denied();
    const owner = actor.role === 'owner';
    return {
      accounts: owner ? state.accounts.map(publicAccount) : [publicAccount(actor)],
      sessions: Object.entries(state.sessions).flatMap(([key, { id, accountId, createdAt }]) =>
        owner || accountId === actor.id ? [{ id, accountId, createdAt, current: key === digest(token) }] : []),
      audit: state.audit.filter(entry => owner || (entry.serverId
        ? can(actor, 'audit', entry.serverId) : entry.actorId === actor.id)).slice(-100).reverse()
        .map(({ actorId, ...entry }) => entry),
    };
  }

  record(actor, action, target, serverId) {
    return this.mutate(state => this.audit(state, actor, action, target, serverId));
  }
}
module.exports = { AccountStore };
