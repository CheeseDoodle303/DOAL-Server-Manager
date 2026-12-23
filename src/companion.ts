export type LiveStatus = {
  serverId: string;
  serverName: string | null;
  connected: boolean;
  lastSeen: number | null;
  pluginVersion: string | null;
  playersOnline: number;
  players?: ReturnType<typeof parseSnapshot>['players'];
  tps?: number;
  mspt?: number;
};

const username = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-zA-Z0-9_]{1,16}$/.test(value);
const metric = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : undefined;

const enchantmentLabels = (value: unknown) => Array.isArray(value)
  ? value.slice(0, 32).flatMap(entry => typeof entry === "string" ? [entry.slice(0, 96)] : [])
  : [];

export function parseSnapshot(body: Record<string, unknown>) {
  const players = (Array.isArray(body.players) ? body.players : [])
    .slice(0, 500)
    .flatMap((p) => {
      if (
        !username(p?.name) ||
        typeof p.world !== 'string' ||
        typeof p.uuid !== 'string'
      )
        return [];
      const stacks: Record<string, unknown>[] = Array.isArray(p.inventory)
        ? p.inventory
        : [];
      const effects: Record<string, unknown>[] | undefined = Array.isArray(p.effects) ? p.effects : undefined;
      const seen = new Set<number>();
      const inventory = stacks.slice(0, 68).flatMap((stack) => {
        if (
          !Number.isInteger(stack?.slot) ||
          Number(stack.slot) < 0 ||
          Number(stack.slot) > 67 ||
          typeof stack.item !== 'string' ||
          !Number.isInteger(stack.amount) || Number(stack.amount) < 1 || seen.has(Number(stack.slot))
        )
          return [];
        seen.add(Number(stack.slot));
        return [
          {
            slot: Number(stack.slot),
            item: String(stack.item).slice(0, 80),
            amount: Number(stack.amount),
            revision:
              typeof stack.revision === 'string'
                ? stack.revision.slice(0, 36)
                : undefined,
            label:
              typeof stack.label === 'string'
                ? stack.label.slice(0, 64)
                : undefined,
            damage: metric(stack.damage),
            maxDamage: metric(stack.maxDamage),
            enchants: enchantmentLabels(stack.enchants),
            storedEnchants: enchantmentLabels(stack.storedEnchants),
          },
        ];
      });
      return [
        {
          name: p.name,
          uuid: String(p.uuid).slice(0, 36),
          world: String(p.world).slice(0, 80),
          health: metric(p.health),
          food: metric(p.food),
          x: Number.isInteger(p.x) ? Number(p.x) : undefined,
          y: Number.isInteger(p.y) ? Number(p.y) : undefined,
          z: Number.isInteger(p.z) ? Number(p.z) : undefined,
          level: metric(p.level),
          armor: metric(p.armor),
          mode:
            typeof p.mode === 'string'
              ? String(p.mode).slice(0, 20)
              : undefined,
          dimension:
            typeof p.dimension === 'string'
              ? String(p.dimension).slice(0, 40)
              : undefined,
          inventoryOmitted: p.inventoryOmitted === true || !Array.isArray(p.inventory),
          inventoryWritable: p.inventoryWritable === true,
          enderWritable: p.enderWritable === true,
          ping: metric(p.ping),
          experienceProgress: metric(p.experienceProgress),
          deaths: metric(p.deaths),
          effects: effects?.slice(0, 32).flatMap(effect => {
            if (typeof effect?.id !== "string") return [];
            return [{ id: effect.id.slice(0, 80), level: metric(effect.level),
              ticks: effect.ticks === -1 ? -1 : metric(effect.ticks) }];
          }),
          inventory,
        },
      ];
    });
  return { players, tps: metric(body.tps), mspt: metric(body.mspt) };
}

export const inventoryActions = ['move_stack', 'remove_stack', 'give_stack'];

export const inventoryMode = (mode?: string) => !!mode && !['CREATIVE', 'SPECTATOR'].includes(mode.toUpperCase());

export function companionEvent(serverId: string, body: Record<string, unknown>) {
  const timestamp = typeof body.timestamp === "number" && Number.isFinite(body.timestamp) ? body.timestamp : Date.now();
  switch (body.type) {
    case "players_snapshot": return { serverId, type: body.type, timestamp };
    case "player_join":
    case "player_leave":
      return { serverId, type: body.type, timestamp,
        playerName: username(body.playerName) ? body.playerName : undefined,
        playerUuid: typeof body.playerUuid === "string" ? body.playerUuid.slice(0, 36) : undefined };
    default: return null;
  }
}

export const playerActions = [
  'heal',
  'feed',
  'kick',
  'op',
  'deop',
  'whitelist_add',
  'whitelist_remove',
  'set_gamemode',
  'teleport_to_player',
];
export const modes = ['survival', 'creative', 'adventure', 'spectator'];
export function validAction(type: string, data: Record<string, unknown> = {}) {
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    Object.keys(data).some(
      (key) =>
        ![
          'message',
          'reason',
          'player',
          'target',
          'gamemode',
          'slot',
          'destination',
          'revision',
          'uuid',
          'amount',
          'item',
        ].includes(key),
    ) ||
    Object.values(data).some(
      (v) => typeof v !== 'string' || v.length > 256 || /[\r\n]/.test(v),
    )
  )
    return false;
  if (type === 'save_all' || type === 'list_players') return true;
  if (type === 'broadcast')
    return typeof data.message === 'string' && !!data.message.trim();
  if (
    [
      ...inventoryActions,
      'experience',
      'follow_player',
    ].includes(type)
  ) {
    const uuid = (v: unknown) =>
      typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
    const slot = (v: unknown) =>
      typeof v === 'string' && /^(?:[0-9]|[12]\d|3[0-5]|4[1-9]|5\d|6[0-7])$/.test(v);
    const amount =
      typeof data.amount === 'string' && /^[1-9]\d{0,2}$/.test(data.amount);
    if (!username(data.player) || !uuid(data.uuid)) return false;
    if (type === 'experience') return amount && Number(data.amount) <= 100;
    if (type === 'follow_player') return username(data.target);
    if (!slot(data.slot)) return false;
    if (type === 'give_stack')
      return (
        amount &&
        Number(data.amount) <= 64 &&
        typeof data.item === 'string' &&
        /^[a-z0-9_]{1,80}$/i.test(data.item)
      );
    return (
      uuid(data.revision) &&
      (type === 'remove_stack' ||
        (slot(data.destination) && data.destination !== data.slot && (Number(data.destination)>=41)===(Number(data.slot)>=41)))
    );
  }
  if (!playerActions.includes(type) || !username(data.player)) return false;
  if (type === 'teleport_to_player') return username(data.target);
  if (type === 'set_gamemode')
    return typeof data.gamemode === 'string' && modes.includes(data.gamemode);
  return true;
}

export function companionCompatibility(software:string,version:string|null){
 const loader=software.toLowerCase();
 if(loader==='paper'||loader==='purpur')return 'Paper/Purpur Companion available; verify the matching server API before installation.';
 if(loader==='fabric'&&version==='26.4.1')return 'Fabric 26.4.1 Companion available.';
 if(loader==='fabric')return 'This Fabric version requires a matching Companion build (current target: 26.4.1).';
 if(loader==='forge'&&version==='1.20.1')return 'Forge 1.20.1 Companion source available. Installation requires the matching 47.x installer, the built mod and Java 17.';
 if(loader==='neoforge'&&version==='1.21.1')return 'NeoForge 1.21.1 Companion source available. Installation requires the matching 21.1.x installer, the built mod and Java 21.';
 if(loader==='forge'||loader==='neoforge')return 'Native Companion unavailable for this Minecraft version.';
 return 'No supported Companion detected for this server software.';
}
