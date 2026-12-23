type ActivitySession = { player: string; joinedAt: number; leftAt: number | null };

export function dailyPlayerActivity(sessions: ActivitySession[], now: number, days: number) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days + 1);
  const boundaries = Array.from({ length: days + 1 }, (_, i) => {
    const boundary = new Date(start);
    boundary.setDate(start.getDate() + i);
    return boundary.getTime();
  });
  const totals = boundaries.slice(0, -1).map(start => ({ start, players: new Set<string>(), playtimeMs: 0 }));
  for (const session of sessions) {
    const from = Math.max(boundaries[0], session.joinedAt);
    const until = Math.min(now, session.leftAt ?? now);
    if (!Number.isFinite(from) || !Number.isFinite(until) || until <= from) continue;

    // Find the local day containing the first instant of overlap.
    let first = 0;
    let last = totals.length;
    while (first + 1 < last) {
      const middle = Math.floor((first + last) / 2);
      if (boundaries[middle] <= from) first = middle;
      else last = middle;
    }
    for (let i = first; i < totals.length && boundaries[i] < until; i++) {
      totals[i].players.add(session.player);
      totals[i].playtimeMs += Math.min(until, boundaries[i + 1]) - Math.max(from, boundaries[i]);
    }
  }
  return totals.map(day => ({ ...day, players: day.players.size }));
}

export function readPlayerStatistic(
  groups: Record<string, Record<string, number>>,
  metric: string,
  legacy?: string,
) {
  const custom = groups['minecraft:custom'] ?? groups.custom;
  const raw = custom?.['minecraft:' + metric] ?? custom?.[metric] ??
    (legacy ? custom?.['minecraft:' + legacy] ?? custom?.[legacy] : undefined);
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : undefined;
}
