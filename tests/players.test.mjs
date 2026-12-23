import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { parseSnapshot, validAction } from '../src/companion.ts';

test('player actions require UUID, item revision and valid storage slots', () => {
  const move = {
    player: 'Alex',
    uuid: randomUUID(),
    revision: randomUUID(),
    slot: '0',
    destination: '1',
  };
  assert(validAction('move_stack', move));
  for (const key of ['uuid', 'revision', 'slot', 'destination', 'player']) {
    assert(!validAction('move_stack', { ...move, [key]: '' }));
  }
  assert(!validAction('move_stack', { ...move, destination: '0' }));
  assert(!validAction('remove_stack', { ...move, slot: '36' }));
  assert(
    validAction('experience', {
      player: 'Alex',
      uuid: move.uuid,
      amount: '20',
    }),
  );
  assert(
    !validAction('experience', {
      player: 'Alex',
      uuid: move.uuid,
      amount: '-1',
    }),
  );
  assert(
    !validAction('give_stack', {
      player: 'Alex',
      uuid: move.uuid,
      item: 'stone',
      amount: '65',
      slot: '2',
    }),
  );
});

test('heartbeat preserves coordinates, equipment, Ender Chest and enchantments', () => {
  const revision = randomUUID();
  const data = parseSnapshot({
    players: [
      {
        name: 'Alex',
        uuid: randomUUID(),
        world: 'world',
        x: -5,
        y: 64,
        z: 15,
        dimension: 'NORMAL',
        ping: 38,
        deaths: 2,
        experienceProgress: 0.4,
        effects: [{id: 'minecraft:speed', level: 2, ticks: -1}],
        inventory: [0, 40, 41, 67, 68].map((slot) => ({
          slot,
          item: 'BOOK',
          amount: 1,
          revision,
          enchants: ['mending 1'],
          damage: 12,
          maxDamage: 64,
        })),
      },
    ],
  });
  const p = data.players[0];
  assert.equal(p.x, -5);
  assert.equal(p.ping, 38);
  assert.equal(p.deaths, 2);
  assert.equal(p.experienceProgress, 0.4);
  assert.deepEqual(p.effects, [{ id: 'minecraft:speed', level: 2, ticks: -1 }]);
  assert.equal(p.inventory[0].maxDamage, 64);
  assert.deepEqual(
    p.inventory.map((s) => s.slot),
    [0, 40, 41, 67],
  );
  assert.equal(p.inventory[0].revision, revision);
  assert.equal(p.inventory[0].enchants[0], 'mending 1');
});
