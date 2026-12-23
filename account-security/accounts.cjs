'use strict';
const { randomBytes, scrypt, scryptSync, timingSafeEqual, randomUUID } = require('node:crypto');
const { promisify } = require('node:util');
const derive = promisify(scrypt);

const roles = Object.freeze({
  owner: [],
  administrator: ['view', 'start', 'stop', 'restart', 'console-read', 'players', 'moderate', 'bans', 'whitelist', 'op', 'inventory-read', 'inventory-write', 'worlds', 'backups', 'restore'],
  moderator: ['view', 'players', 'moderate', 'bans', 'whitelist', 'inventory-read'],
  operator: ['view', 'start', 'stop', 'restart', 'console-read', 'players'],
  viewer: ['view', 'players'],
  custom: [],
});
const delegable = Object.freeze([...new Set(Object.values(roles).flat()), 'console-write', 'audit', 'repository-read', 'software-read', 'world-import', 'world-export', 'world-duplicate', 'world-rename', 'backup-retain', 'remote-backup-export', 'monitor-read']);
const labels = Object.freeze({
  'monitor-read': 'View server health and performance history',
  'repository-read': 'Browse compatible mods and plugins', 'software-read': 'View installed server software',
  'world-import': 'Import worlds', 'world-export': 'Export worlds', 'world-duplicate': 'Duplicate worlds', 'world-rename': 'Rename worlds', 'backup-retain': 'Archive older backups', 'remote-backup-export': 'Download complete backups remotely',
  view: 'View server', start: 'Start server', stop: 'Stop server', restart: 'Restart server',
  'console-read': 'View console', 'console-write': 'Execute console commands',
  players: 'View players', moderate: 'Moderate players', bans: 'Manage bans',
  whitelist: 'Manage whitelist', op: 'Manage operator permissions',
  'inventory-read': 'View inventory', 'inventory-write': 'Modify inventory',
  worlds: 'Manage worlds', backups: 'Manage backups', restore: 'Restore backups', audit: 'View server audit logs',
});
const legacy = { read: 'view', console: 'console-read', configure: 'config' };

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256)
    throw Error('Use a password with 12 to 256 characters.');
}
function encode(salt, key) {
  return 'scrypt:' + salt.toString('hex') + ':' + key.toString('hex');
}
function hashPassword(password) {
  validatePassword(password);
  const salt = randomBytes(16);
  return encode(salt, scryptSync(password, salt, 64));
}
async function hash(password) {
  validatePassword(password);
  const salt = randomBytes(16);
  return encode(salt, await derive(password, salt, 64));
}
function credentials(password, encoded) {
  if (typeof password !== 'string' || password.length > 256 ||
      typeof encoded !== 'string' || !/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(encoded)) return null;
  const [, salt, key] = encoded.split(':');
  return [Buffer.from(salt, 'hex'), Buffer.from(key, 'hex')];
}
function verifyPassword(password, encoded) {
  const pair = credentials(password, encoded);
  return !!pair && timingSafeEqual(scryptSync(password, pair[0], 64), pair[1]);
}
async function verify(password, encoded) {
  const pair = credentials(password, encoded);
  return !!pair && timingSafeEqual(await derive(password, pair[0], 64), pair[1]);
}
function accountRecord(name, role, serverIds, permissions) {
  if (typeof name !== 'string' || !name.trim() || name.length > 80 || /[\x00-\x1f\x7f]/.test(name) ||
      !Object.hasOwn(roles, role) || !Array.isArray(serverIds) || serverIds.length > 1000 ||
      serverIds.some(id => typeof id !== 'string' || !id || id.length > 128)) throw Error('Invalid account details.');
  const scopes = [...new Set(serverIds)];
  if (!permissions || typeof permissions !== 'object' || Array.isArray(permissions)) throw Error('Invalid permissions.');
  const grants = Object.fromEntries(Object.entries(permissions).map(([id, values]) => {
    if (!scopes.includes(id) || !Array.isArray(values) || values.length > delegable.length ||
        values.some(value => !delegable.includes(value))) throw Error('Invalid server permissions.');
    return [id, [...new Set(values)]];
  }));
  return { id: randomUUID(), name: name.trim(), role, serverIds: scopes, permissions: grants, disabled: false };
}
function createAccount(name, password, role = 'viewer', serverIds = []) {
  return { ...accountRecord(name, role, serverIds, {}), passwordHash: hashPassword(password) };
}
function can(account, permission, serverId) {
  if (!account || account.disabled || account.invite || !Object.hasOwn(roles, account.role) ||
      typeof permission !== 'string') return false;
  if (account.role === 'owner') return true;
  if (typeof serverId !== 'string' || !account.serverIds.includes(serverId)) return false;
  const granted = Object.hasOwn(account.permissions ?? {}, serverId)
    ? account.permissions[serverId] : roles[account.role];
  return permission === 'lifecycle'
    ? ['start', 'stop', 'restart'].every(value => granted.includes(value))
    : granted.includes(Object.hasOwn(legacy, permission) ? legacy[permission] : permission);
}
function publicAccount(account) {
  const { id, name, role, serverIds, disabled } = account;
  return { id, name, role, serverIds, disabled, permissions: account.permissions ?? {}, defaults: roles[role], pending: !!account.invite };
}
module.exports = { roles, delegable, labels, accountRecord, hashPassword, verifyPassword, hash, verify, createAccount, can, publicAccount };
