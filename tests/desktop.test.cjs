const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');
const scheduler = require('../src/scheduler.ts');
const { outputText } = ts.transpileModule(
  fs.readFileSync(path.join(__dirname, '../src/desktop.ts'), 'utf8'),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  },
);
const prefs = { tray: false, startup: false, native: false, updates: false };
function fixture(
  t,
  feed = 'https://updates.invalid/squirrel/',
  storage = scheduler,
  github,
) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'doal-desktop-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const logins = [];
  const app = Object.assign(new EventEmitter(), {
    getAppMetrics: () => [
      { memory: { workingSetSize: 715 }, name: 'private', pid: 234 },
    ],
    isPackaged: true,
    getVersion: () => '1.0.1',
    getPath: () => root,
    setLoginItemSettings: (o) => logins.push(o.openAtLogin),
  });
  const updater = Object.assign(new EventEmitter(), {
    checks: 0,
    installs: 0,
    setFeedURL({ url }) {
      this.feed = url;
    },
    checkForUpdates() {
      this.checks++;
    },
    quitAndInstall() {
      this.installs++;
    },
  });
  const out = {};
  const execPath = path.join(root, 'app-1.0.1', 'doal.exe');
  if (github?.squirrel !== false && github)
    fs.writeFileSync(path.join(root, 'Update.exe'), 'fixture');
  const importModule = (id) =>
    id === 'electron'
      ? {
          app,
          autoUpdater: updater,
          dialog: {
            showSaveDialog: async () => ({
              filePath: path.join(root, 'support.json'),
            }),
          },
        }
      : id === './githubUpdates'
        ? (github ?? require('../src/githubUpdates.ts'))
        : id === './scheduler'
          ? storage
          : require(id);
  new Function(
    'exports',
    'require',
    'process',
    'DOAL_UPDATE_FEED',
    'DOAL_UPDATE_PUBLIC_KEY',
    outputText,
  )(
    out,
    importModule,
    {
      platform: 'win32',
      arch: 'x64',
      versions: { electron: '45' },
      resourcesPath: root,
      argv: [],
      execPath,
    },
    feed,
    github?.key,
  );
  let busy = true;
  const desktop = new out.Desktop(() => busy);
  return {
    desktop,
    updater,
    root,
    logins,
    stop() {
      busy = false;
    },
    start() {
      busy = true;
    },
    act: (...args) => desktop.action({}, ...args),
  };
}

test('support report uses an allowlist and never overwrites existing files', async (t) => {
  const { desktop, act, root } = fixture(t);
  await desktop.init();
  assert.match((await act('report')).message, /saved/);
  const file = path.join(root, 'support.json');
  const report = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(report.workingSetKiB, 715);
  assert.deepEqual(Object.keys(report), [
    'created',
    'version',
    'packaged',
    'platform',
    'architecture',
    'electron',
    'processCount',
    'workingSetKiB',
    'busy',
    'updateConfigured',
    'updatePending',
  ]);
  fs.writeFileSync(file, 'keep');
  await assert.rejects(act('report'), /unused/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'keep');
});
test('desktop ignores insecure or credential-bearing update sources', async (t) => {
  for (const feed of [
    'http://updates.invalid/',
    'https://u:p@updates.invalid/',
    'https://updates.invalid/?secret',
    'https://updates.invalid/#tag',
    'bogus',
  ]) {
    const { desktop, updater, act } = fixture(t, feed);
    await desktop.init();
    assert.equal((await act('check')).feed, false);
    assert.equal(updater.checks, 0);
    assert.equal(updater.feed, undefined);
  }
});
test('desktop coalesces checks, retries failures and defers a downloaded update during server activity', async (t) => {
  const { desktop, updater, root, act, stop, start } = fixture(t);
  stop();
  fs.writeFileSync(
    path.join(root, 'desktop.json'),
    JSON.stringify({ ...prefs, updates: true }),
  );
  await desktop.init();
  assert.equal(updater.checks, 1);
  await act('check');
  assert.equal(updater.checks, 1);
  updater.emit('error', Error('network'));
  await act('check');
  assert.equal(updater.checks, 2);
  updater.emit('update-available');
  updater.emit('update-downloaded');
  assert.equal((await act('check')).ready, true);
  assert.equal(updater.checks, 2);
  start();
  await assert.rejects(act('apply'), /Stop all servers/);
  assert.equal(updater.installs, 0);
  stop();
  await act('apply');
  assert.equal(updater.installs, 1);
});
test('GitHub update staging waits for explicit confirmation and a quiet server before invoking Squirrel', async (t) => {
  let staged;
  let downloads = 0;
  const { desktop, updater, act, stop } = fixture(t, '', scheduler, {
    key: 'fixture',
    async githubFeed(version, key, token, root, signal) {
      assert.equal(version, '1.0.1');
      assert.equal(key, 'fixture');
      assert.equal(token, '');
      assert(signal instanceof AbortSignal);
      downloads++;
      staged = fs.mkdtempSync(path.join(root, 'verified-'));
      return staged;
    },
  });
  await desktop.init();
  await act('check');
  assert.equal(downloads, 1);
  assert.equal(updater.checks, 0);
  assert.equal((await act('get')).ready, true);
  assert.equal(desktop.installingUpdate, false);
  await assert.rejects(act('apply'), /Stop all servers/);
  assert.equal(updater.checks, 0);
  stop();
  await act('apply');
  assert.equal(updater.checks, 1);
  assert.equal(updater.feed, staged);
  assert.equal(desktop.installingUpdate, true);
  assert.equal(updater.installs, 0);
  updater.emit('update-downloaded');
  assert.equal(desktop.installingUpdate, false);
  assert.equal(updater.installs, 1);
});
test('GitHub updates are unavailable in a portable copy without Squirrel', async (t) => {
  const { desktop, updater, act } = fixture(t, '', scheduler, {
    key: 'fixture',
    squirrel: false,
  });
  await desktop.init();
  assert.equal((await act('check')).feed, false);
  assert.equal(updater.checks, 0);
});
test('desktop rolls login startup back when preference persistence fails', async (t) => {
  const { desktop, act, logins } = fixture(t, '', {
    ...scheduler,
    atomicJson: async () => {
      throw Error('disk full');
    },
  });
  await desktop.init();
  await assert.rejects(act('save', { ...prefs, startup: true }), /disk full/);
  assert.deepEqual(logins, [true, false]);
  assert.equal((await act('get')).startup, false);
});
