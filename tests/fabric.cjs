const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function testFabric({ js, until, server }) {
  const source = process.env.DOAL_FABRIC_TEST_SERVER;
  assert(source && path.isAbsolute(source), 'Set DOAL_FABRIC_TEST_SERVER to a local Fabric 26.4.1 test server.');
  const launcher = 'fabric-server-mc.26.4.1-loader.0.20.1-launcher.1.1.2.jar';
  const fixture = path.join(server.path, 'paper-1.20.4.jar');
  assert.equal(fs.statSync(fixture).size, 0);
  fs.unlinkSync(fixture);
  for (const entry of ['libraries', 'versions', '.fabric', launcher, 'eula.txt']) {
    fs.cpSync(path.join(source, entry), path.join(server.path, entry), { recursive: true });
  }
  assert.match(fs.readFileSync(path.join(server.path, 'eula.txt'), 'utf8'), /^eula=true\r?$/m);
  fs.writeFileSync(path.join(server.path, 'server.properties'), 'server-ip=127.0.0.1\nserver-port=0\nview-distance=2\nsimulation-distance=2\n');
  const id = JSON.stringify(server.id);
  const invoke = (operation, args = '') => js('window.doal.' + operation + '(' + id + args + ')');
  assert.equal((await invoke('setActiveServerJar', ',' + JSON.stringify(launcher))).ok, true);
  assert.equal((await invoke('installCompanionPlugin')).ok, true);
  const result = await invoke('startServer', ',{ minMemoryGb: 1, maxMemoryGb: 2 }');
  assert.equal(result.ok, true, result.error);
  try {
    await until('window.doal.getCompanionStatus(' + id + ').then(s => s.connected && s.mspt >= 0 && s.pluginVersion === "0.4.0-fabric")', 60000);
    const status = await invoke('getCompanionStatus');
    assert.equal(status.installedVersion, '0.4.0 (Fabric)');
    assert.deepEqual(status.players, []);
    console.log('Fabric 26.4.1 Java server connected using the rebuilt companion');
  } finally {
    await invoke('stopServer');
    await until('window.doal.getServerStatus(' + id + ').then(s => s.state === "stopped")', 20000);
  }
};
