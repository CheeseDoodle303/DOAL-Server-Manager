const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

async function localPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

module.exports = async function testLivePlayer({ js, server, owner, win }) {
  const fixture = process.env.DOAL_PLAYER_SERVER;
  const acceptedEula = process.env.DOAL_PLAYER_EULA;
  const simulated = process.env.DOAL_PLAYER_CARPET === '1';
  const protocol = simulated ? null : require(path.resolve(process.env.DOAL_PLAYER_PROTOCOL));
  const fabric = fs.statSync(fixture).isDirectory();
  assert(!simulated || fabric, 'Carpet fixtures require Fabric.');
  const launcher = fabric
    ? 'fabric-server-mc.26.4.1-loader.0.20.1-launcher.1.1.2.jar'
    : path.basename(fixture);
  const provider = fabric ? 'Fabric' : launcher.startsWith('purpur') ? 'Purpur' : 'Paper';
  const port = await localPort();
  const name = 'DOALFixture';
  const prior = path.join(server.path, 'paper-1.20.4.jar');
  assert.equal(fs.statSync(prior).size, 0);
  fs.unlinkSync(prior);
  if (fabric) {
    for (const entry of ['libraries', 'versions', '.fabric', launcher]) {
      fs.cpSync(path.join(fixture, entry), path.join(server.path, entry), { recursive: true });
    }
    if (process.env.DOAL_PLAYER_FABRIC_MODS) {
      fs.cpSync(process.env.DOAL_PLAYER_FABRIC_MODS, path.join(server.path, 'mods'), { recursive: true });
    }
  } else {
    assert(/^(?:paper|purpur).*\.jar$/i.test(launcher));
    fs.copyFileSync(fixture, path.join(server.path, launcher));
    if (process.env.DOAL_PLAYER_CACHE === '1') {
      for (const entry of ['cache','libraries','versions']) {
        fs.cpSync(path.join(path.dirname(fixture),entry),path.join(server.path,entry),{recursive:true});
      }
    }
  }
  assert.match(fs.readFileSync(acceptedEula, 'utf8'), /^eula=true\r?$/m);
  fs.copyFileSync(acceptedEula, path.join(server.path, 'eula.txt'));
  fs.writeFileSync(path.join(server.path, 'server.properties'),
    ['server-ip=127.0.0.1', 'server-port=' + port, 'online-mode=false', 'enforce-secure-profile=false',
      'view-distance=2', 'simulation-distance=2', 'spawn-protection=0', 'difficulty=peaceful', 'white-list=false', 'enforce-whitelist=false', ''].join('\n'));

  const call = (operation, ...args) => js('window.doal.' + operation + '(' + args.map(arg => JSON.stringify(arg)).join(',') + ')');
  const invoke = (operation, ...args) => call(operation, server.id, ...args);
  const account = (action, data) => data ? call('accountAction', action, data) : call('accountAction', action);
  const view = (await call('getServers')).find(entry => entry.id !== server.id);
  assert.equal((await invoke('setActiveServerJar', launcher)).ok, true);
  assert.equal((await invoke('installCompanionPlugin')).ok, true);
  if (process.env.DOAL_PLAYER_JAVA) {
    const { dialog } = require('electron');
    const original = dialog.showOpenDialog;
    try {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [process.env.DOAL_PLAYER_JAVA] });
      assert.equal((await invoke('chooseJava', false)).javaPath, process.env.DOAL_PLAYER_JAVA);
    } finally {
      dialog.showOpenDialog = original;
    }
  }
  const result = await invoke('startServer', { minMemoryGb: 1, maxMemoryGb: 2 });
  assert.equal(result.ok, true, result.error);

  async function waitFor(check, message, timeout = 20000) {
    const deadline = Date.now() + timeout;
    do {
      const value = await check();
      if (value) return value;
      await delay(200);
    } while (Date.now() < deadline);
    throw Error(provider + ': ' + message);
  }
  async function player(test = () => true) {
    const state = await invoke('getCompanionStatus');
    const live = state.players?.find(player => player.name === name);
    return state.connected && live && test(live) && live;
  }
  const stack = (live, slot) => live.inventory.find(item => item.slot === slot);
  function expectItem(live, slot, id) {
    return stack(live, slot)?.item.toLowerCase().replace(/^minecraft:/, '') === id;
  }
  const serverCommand = async command => assert.equal((await invoke('sendServerCommand', command)).ok, true);
  let client;
  try {
    await waitFor(async () => (await invoke('getCompanionStatus')).connected, 'server did not start', 100000);
    let connectionError;
    const clientStates = [];
    if (simulated) {
      await serverCommand('player ' + name + ' spawn');
    } else {
      client = protocol.createClient({ host: '127.0.0.1', port, username: name, auth: 'offline',
        version: process.env.DOAL_PLAYER_VERSION || '1.20.4' });
      client.on('error', error => { connectionError = error; });
      client.on('state', state => { clientStates.push(state); });
      client.on('end', reason => { connectionError ??= Error('Connection ended: ' + reason); });
      for (const event of ['kick_disconnect', 'disconnect']) {
        client.on(event, packet => { connectionError = Error(JSON.stringify(packet)); });
      }
    }
    const live = await waitFor(async () => {
      if (connectionError) throw connectionError;
      return player();
    }, 'connected client did not appear in DOAL', 45000).catch(error => {
      throw Error(error.message + ' (client states: ' + clientStates.join(', ') + ')');
    });
    const identity = { uuid: live.uuid, player: name };
    if (simulated) await serverCommand('gamemode survival ' + name);
    for (const [slot, material] of [
      ['hotbar.0', 'diamond_sword'],
      ['armor.chest', 'iron_chestplate'],
      ['weapon.offhand', 'shield'],
      ['enderchest.0', 'apple'],
    ]) {
      await serverCommand('item replace entity ' + name + ' ' + slot + ' with minecraft:' + material);
    }
    await serverCommand('enchant ' + name + ' minecraft:sharpness 2');
    const book = fabric
      ? 'minecraft:enchanted_book[minecraft:stored_enchantments={"minecraft:sharpness":2}]'
      : 'minecraft:enchanted_book{StoredEnchantments:[{id:"minecraft:sharpness",lvl:2s}]}';
    await serverCommand('item replace entity ' + name + ' hotbar.7 with ' + book);
    const loaded = await waitFor(() => player(p =>
      expectItem(p, 38, 'iron_chestplate') && expectItem(p, 40, 'shield') && expectItem(p, 41, 'apple') &&
      expectItem(p, 0, 'diamond_sword') && stack(p, 0).enchants.length && stack(p, 7)?.storedEnchants.length
    ), 'equipment, Ender Chest, applied or stored enchantments were missing');
    assert(stack(loaded, 0).maxDamage > 0);
    assert(stack(loaded, 40).maxDamage > 0);
    assert(stack(loaded, 0).revision);
    await waitFor(async () => await js("!!document.querySelector('.server-row-button')"), 'server row missing');
    await js("document.querySelector('.server-row-button').click()");
    await waitFor(async () => await js("!![...document.querySelectorAll('button')].find(b => b.textContent.trim()==='Players')"), 'Players tab missing');
    await js("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Players').click()");
    await waitFor(async () => await js("[...document.querySelectorAll('.player-directory-item')].some(b => b.textContent.includes('DOALFixture'))"), 'connected player absent from the directory');
    await js("[...document.querySelectorAll('.player-directory-item')].find(b=>b.textContent.includes('DOALFixture')).click()");
    await js("[...document.querySelectorAll('[role=tab]')].find(b=>b.textContent.trim()==='Inventory').click()");
    await waitFor(async () => await js("document.querySelectorAll('.doal-slot-grid button').length === 68"), 'inventory did not render all 68 slots');
    await waitFor(async () => await js("[...document.querySelectorAll('.doal-slot-grid img')].filter(img => img.complete && img.naturalWidth > 0).length >= 3"),
      'licensed inventory sprites did not load');

    if(process.env.DOAL_CAPTURE_LIVE==='1' && client && !fabric){
      await require('./ui-audit.cjs').live({win,js,waitFor,client,provider});
    }
    const author = { name: 'Fixture editor', password: 'editor-fixture-password' };
    const reader = { name: 'Fixture reader', password: 'reader-fixture-password' };
    for (const [member, permissions] of [
      [author, ['view', 'players', 'inventory-read', 'inventory-write', 'audit']],
      [reader, ['view', 'players']],
    ]) {
      await account('add', member);
      const added = (await account('details')).accounts.find(user => user.name === member.name);
      await account('server-permissions',{id:added.id,serverId:server.id,assigned:true,grants:permissions});
    }
    await account('logout');
    await account('login', reader);
    const redacted = await player();
    assert.equal(redacted.inventoryOmitted, true);
    assert.deepEqual(redacted.inventory, []);
    await assert.rejects(invoke('sendCompanionCommand', 'remove_stack', {
      ...identity, slot: '0', revision: stack(loaded, 0).revision,
    }), /permission/i);
    await account('logout');
    await account('login', author);
    await assert.rejects(call('sendCompanionCommand', view.id, 'give_stack', {
      ...identity, slot: '4', item: 'stone', amount: '1',
    }), /permission/i);

    const send = (type, data) => invoke('sendCompanionCommand', type, { ...identity, ...data });
    const revision = stack(loaded, 0).revision;
    const moved = await send('move_stack', { slot: '0', destination: '1', revision });
    assert.equal(moved.ok, true, moved.error);
    const afterMove = await waitFor(() => player(p => !stack(p, 0) && expectItem(p, 1, 'diamond_sword')), 'moved stack did not synchronize');
    assert.deepEqual(stack(afterMove, 1).enchants, stack(loaded, 0).enchants);
    assert.equal((await send('remove_stack', { slot: '1', revision })).ok, false);
    assert.equal((await send('remove_stack', { slot: '1', revision: stack(afterMove, 1).revision })).ok, true);
    await waitFor(() => player(p => !stack(p, 1)), 'removed stack did not synchronize');
    assert.equal((await send('give_stack', { slot: '2', item: 'apple', amount: '3' })).ok, true);
    await waitFor(() => player(p => expectItem(p, 2, 'apple') && stack(p, 2).amount === 3), 'given stack did not synchronize');
    const details = await account('details');
    for (const action of ['Inventory move stack', 'Inventory remove stack', 'Inventory give stack']) {
      assert.equal(details.audit.filter(entry => entry.action === action && entry.target === name &&
        entry.serverId === server.id && entry.actor === author.name).length, 1);
    }
    if(loaded.enderWritable){
      const item=stack(loaded,41);
      assert(item.revision);
      const movedEnder=await send('move_stack',{slot:'41',destination:'42',revision:item.revision});
      assert.equal(movedEnder.ok,true,movedEnder.error);
      const ender=await waitFor(()=>player(p=>!stack(p,41)&&expectItem(p,42,'apple')),'Ender Chest move did not synchronize');
      assert.equal((await send('remove_stack',{slot:'42',revision:stack(ender,42).revision})).ok,true);
      await waitFor(()=>player(p=>!stack(p,42)),'Ender Chest remove did not synchronize');
      assert.equal((await send('give_stack',{slot:'41',item:'apple',amount:'2'})).ok,true);
      await waitFor(()=>player(p=>stack(p,41)?.amount===2),'Ender Chest give did not synchronize');
    }else if(!fabric)assert.fail('Expected writable Ender Chest');
    console.log(provider + (simulated ? ' (Carpet player)' : ' (connected client)') + ': inventory, equipment, Ender Chest, permissions and audit passed');
  } catch (error) {
    const log = path.join(server.path, 'logs', 'latest.log');
    if (fs.existsSync(log)) console.error(fs.readFileSync(log, 'utf8').split('\n').slice(-18).join('\n'));
    throw error;
  } finally {
    client?.end('Test finished');
    await account('logout');
    await account('login', owner);
    await invoke('stopServer');
    await waitFor(async () => ['error', 'stopped'].includes((await invoke('getServerStatus')).state), 'server did not stop');
  }
};
