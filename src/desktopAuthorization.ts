import type { Account } from './accountTypes';
import { can as allowed } from '../account-security/accounts.cjs';

const groups: Record<string, string[]> = {
  signedIn: ['servers:get', 'servers:statuses'],
  owner: [
    'remote:host', 'system:stats', 'desktop:settings', 'monitor:action', 'servers:add-existing', 'servers:reconnect',
    'servers:remove', 'software:versions', 'companion:get-config',
  ],
  ownerServer: [
    'servers:rename', 'servers:save-launch', 'servers:choose-java', 'servers:set-active-jar',
    'servers:properties', 'servers:properties:save', 'software:install',
    'repository:update', 'repository:install', 'ecosystem:scan', 'companion:install-plugin',
    'files:search', 'files:transfer', 'files:browse', 'files:read-text', 'files:write-text', 'files:create',
    'files:delete', 'files:rename', 'files:list', 'files:add', 'files:remove',
    'jobs:manage', 'discord:manage', 'operations:manage', 'webhook:manage', 'companion:get-last-frame',
    'servers:launch-settings','software:recovery','software:rollback','files:archive','files:progress','backups:archive-location','backups:archive-settings','backups:import-archive','worlds:seed-config','players:offline-heal',
  ],
  'monitor-read': ['operations:read'],
  'world-import': ['worlds:import'],
  'world-export': ['worlds:export'],
  'world-duplicate': ['worlds:duplicate'],
  'world-rename': ['worlds:rename'],
  'backup-retain': ['backups:retain'],
  'remote-backup-export': ['remote:backup-export'],
  'repository-read': ['repository:search','repository:versions','repository:updates'],
  'software-read': ['servers:jars'],
  view: ['servers:status', 'servers:detect', 'companion:get-status'],
  start: ['servers:start'],
  stop: ['servers:stop', 'servers:force-stop'],
  restart: ['servers:restart'],
  'console-read': [
    'console:get-data', 'servers:crash-logs', 'servers:read-diagnostic-log',
    'servers:console-output',
  ],
  'console-write': [
    'servers:command', 'console:record-command', 'console:clear-history', 'console:save-command',
    'console:delete-command', 'console:set-alias', 'console:delete-alias',
  ],
  players: [
    'players:get', 'players:details', 'players:search', 'players:activity',
    'players:analytics', 'players:directory', 'players:history', 'players:access-lists',
  ],
  moderate: ['players:notes','players:last-death-teleport'],
  audit: ['players:moderation-history'],
  bans: ['players:temp-ban', 'players:ban-list'],
  worlds: ['worlds:details', 'worlds:list', 'worlds:delete', 'worlds:switch'],
  backups: ['backups:list', 'backups:create', 'backups:verify', 'backups:delete', 'backups:export'],
  restore: ['backups:restore'],
};

const policies = new Map(Object.entries(groups).flatMap(([permission, channels]) =>
  channels.map(channel => [channel, permission] as const)));
const moderation = new Map([
  ['kick', 'moderate'], ['ban', 'bans'], ['unban', 'bans'], ['op', 'op'], ['deop', 'op'],
  ['whitelist-add', 'whitelist'], ['whitelist-remove', 'whitelist'],
  ['whitelist', 'whitelist'], ['unwhitelist', 'whitelist'],
]);
const lists = new Map([['whitelist', 'whitelist'], ['operators', 'op'], ['bannedPlayers', 'bans']]);
const companion = new Map([
  ['move_stack', 'inventory-write'], ['remove_stack', 'inventory-write'], ['give_stack', 'inventory-write'],
  ['op', 'op'], ['deop', 'op'], ['whitelist_add', 'whitelist'], ['whitelist_remove', 'whitelist'],
  ['list_players', 'players'], ['save_all', 'console-write'], ['broadcast', 'console-write'],
  ...['kick', 'heal', 'feed', 'set_gamemode', 'teleport_to_player', 'experience', 'follow_player']
    .map(action => [action, 'moderate'] as const),
]);

export function serverPermission(account: Account, permission: string, id: unknown) {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 &&
    allowed(account, 'view', id) && allowed(account, permission, id);
}

export function authorizeDesktop(account: Account, channel: string, args: unknown[]) {
  const [id, action, variant] = args;
  let permission = policies.get(channel);
  if (channel === 'players:moderate' || channel === 'players:access-update')
    permission = moderation.get(variant as string);
  if (channel === 'players:update') permission = lists.get(action as string);
  if (channel === 'companion:send-command') permission = companion.get(action as string);
  if (channel === 'servers:java-diagnostics' || channel === 'monitor:read')
    permission = id === undefined ? 'owner' : 'ownerServer';
  if (channel === 'servers:process-details') permission = 'ownerServer';
  if (channel === 'remote:backup-export') return serverPermission(account, 'backups', id) && serverPermission(account, 'remote-backup-export', id);
  if (permission === 'signedIn') return true;
  if (permission === 'owner') return account.role === 'owner';
  if (permission === 'ownerServer') return account.role === 'owner' && serverPermission(account, 'view', id);
  return !!permission && serverPermission(account, permission, id);
}

export function filterCompanion<T extends { serverId: string; players?: unknown[] }>(account: Account, status: T): T {
  if (account.role === 'owner') return status;
  if (!serverPermission(account, 'players', status.serverId)) return { ...status, players: undefined };
  if (serverPermission(account, 'inventory-read', status.serverId)) return status;
  return {
    ...status,
    players: status.players?.map(player => ({ ...(player as object), inventory: [] as never[], inventoryOmitted: true, inventoryWritable: false, enderWritable: false })),
  };
}
