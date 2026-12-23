import test from 'node:test';
import assert from 'node:assert/strict';
import { companionEvent, inventoryMode, parseSnapshot, validAction } from '../src/companion.ts';

test('player event notifications expose only the fields used by the renderer', () => {
  const payload = { type: 'players_snapshot', timestamp: 50, players: [{ inventory: [{ item: 'DIAMOND' }] }] };
  assert.deepEqual(companionEvent('one', payload), { serverId: 'one', type: 'players_snapshot', timestamp: 50 });
  assert.deepEqual(companionEvent('one', { ...payload, type: 'player_join', playerName: 'Fixture' }),
    { serverId: 'one', type: 'player_join', playerName: 'Fixture', playerUuid: undefined, timestamp: 50 });
  assert.equal(companionEvent('one', { type: 'unsupported' }), null);
});

test('inventory snapshots preserve capability, slot ordering and revisions', () => {
  const uuid = '16e62bcb-6f09-4cad-9fba-204f7b3bea31';
  const [player] = parseSnapshot({
    players: [{ name: 'Fixture', world: 'world', uuid, inventoryWritable: true, inventory:
      [{ slot: 0, item: 'DIAMOND_SWORD', amount: 1, revision: uuid, damage: 12, maxDamage: 1561, enchants: ['sharpness 2'] },
        { slot: 38, item: 'IRON_CHESTPLATE', amount: 1 }, { slot: 40, item: 'SHIELD', amount: 1 },
        { slot: 41, item: 'APPLE', amount: 3 }, { slot: 41, item: 'BREAD', amount: 1 }],
    }],
  }).players;
  assert(player.inventoryWritable);
  assert.deepEqual(player.inventory.map(stack => stack.slot), [0, 38, 40, 41]);
  assert.equal(player.inventory[0].revision, uuid);
  assert(validAction('move_stack', { player: player.name, uuid, revision: uuid, slot: '0', destination: '6' }));
  assert(!validAction('move_stack', { player: player.name, uuid, revision: '-'.repeat(36), slot: '0', destination: '6' }));
  assert(inventoryMode('survival'));
  assert.equal(inventoryMode('SPECTATOR'), false);
});
