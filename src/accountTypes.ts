export type AccountRole = 'owner' | 'administrator' | 'moderator' | 'operator' | 'viewer' | 'custom';
export type Access = Record<string, string[]>;
export type Account = {
  id: string;
  name: string;
  role: AccountRole;
  serverIds: string[];
  permissions: Access;
  disabled: boolean;
  pending: boolean;
  defaults: string[];
};
export type AccountStatus = { initialized: boolean; account: Account | null };
export type AccountDetails = {
  accounts: Account[];
  sessions: { id: string; accountId: string; current: boolean; createdAt: number | null }[];
  audit: { id: string; at: number; actor: string; action: string; target?: string; serverId?: string }[];
  roles: Record<AccountRole, string[]>;
  labels: Record<string, string>;
};

export function hasAccess(account: Account, serverId: string, permission: string) {
  if (account.role === 'owner') return true;
  const grants = Object.hasOwn(account.permissions, serverId) ? account.permissions[serverId] : account.defaults;
  return account.serverIds.includes(serverId) && grants.includes('view') && grants.includes(permission);
}
