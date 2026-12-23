import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyPlayerActivity, readPlayerStatistic } from '../src/playerAnalytics.ts';

test('daily activity clips historical and current sessions to local days and counts a player once', () => {
  const today = new Date(2026, 11, 21, 0);
  const t = today.getTime();
  const hour = 3_600_000;
  const now = t + 2 * hour;
  const output = dailyPlayerActivity([
    { player: 'one', joinedAt: t - hour, leftAt: t + hour },
    { player: 'one', joinedAt: t + hour, leftAt: now },
    { player: 'two', joinedAt: t + hour, leftAt: null },
    { player: 'invalid', joinedAt: now, leftAt: null },
  ], now, 2);
  assert.deepEqual(output.map(({ players, playtimeMs }) => ({ players, playtimeMs })), [
    { players: 1, playtimeMs: hour },
    { players: 2, playtimeMs: 3 * hour },
  ]);
});

test('world statistics preserve zero and recognize previous Minecraft statistic keys', () => {
  assert.equal(readPlayerStatistic({ 'minecraft:custom': { 'minecraft:deaths': 0 } }, 'deaths'), 0);
  assert.equal(readPlayerStatistic({ custom: { play_one_minute: 800 } }, 'play_time', 'play_one_minute'), 800);
  assert.equal(readPlayerStatistic({ custom: { deaths: -1 } }, 'deaths'), undefined);
});
