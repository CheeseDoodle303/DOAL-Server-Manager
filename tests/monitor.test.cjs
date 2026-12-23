const { test } = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');
const ts = require('typescript');
test('monitor uses registered roots and local TCP only, keeps storage preference', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'monitor-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const stored = path.join(root, 'servers');
  await fs.mkdir(stored);
  const handlers = {};
  const electron = {
    app: { getPath: () => root },
    BrowserWindow: { fromWebContents: (webContents) => ({ webContents }) },
    dialog: {
      showOpenDialog: async () => ({ filePaths: [stored], canceled: false }),
    },
    ipcMain: { handle: (name, handler) => (handlers[name] = handler) },
  };
  const source = await fs.readFile(path.resolve('src/monitor.ts'), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;
  const api = {};
  new Function('exports', 'require', code)(api, (key) =>
    key === 'electron' ? electron : key === './scheduler' ? require('../src/scheduler.ts') : require(key),
  );
  api.registerMonitor(
    electron.ipcMain,
    async () => [{ id: 'test', path: root }],
    () => undefined,
    () => ({players: null, tps: null, mspt: null}),
  );
  const sender = { mainFrame: {} };
  const event = { sender, senderFrame: sender.mainFrame };
  const check = () => handlers['monitor:read'](event, 'test');
  const full = await handlers['monitor:read'](event);
  assert(full.disk.total > 0);
  assert.ok(full.history);
  const light = await handlers['monitor:read'](event, undefined, false);
  assert.equal(light.history, undefined);
  assert.deepEqual(light.samples, full.samples);
  assert.equal(await handlers['monitor:action'](event, 'choose'), stored);
  assert.equal(api.defaultServerDirectory(), stored);
  assert.equal(await handlers['monitor:action'](event, 'reset'), root);
  await assert.rejects(handlers['monitor:read'](event, 'bogus'), /not found/);
  await assert.rejects(handlers['monitor:read']({ sender }, 'test'), /frame/);
  const socket = net.createServer((client) => client.end());
  await new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve));
  const file = path.join(root, 'server.properties');
  const port = socket.address().port;
  try {
    await fs.writeFile(file, 'server-ip=\r\nserver-port=' + port + '\r\n');
    assert.equal((await check()).check.reachable, true);
  } finally {
    await new Promise((resolve) => socket.close(resolve));
  }
  assert.equal((await check()).check.reachable, false);
  await fs.writeFile(file, 'server-ip=example.invalid\nserver-port=25565');
  await assert.rejects(check(), /local interface/);
  await fs.writeFile(file, 'server-port=65600');
  await assert.rejects(check(), /Invalid server-port/);
});
