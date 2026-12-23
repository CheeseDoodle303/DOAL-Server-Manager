const { app } = require('electron');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const base = path.join(root, '.vite/companion-test');
const build = path.join(base, 'build');
fs.mkdirSync(build, { recursive: true });
const replay = process.argv.includes('--replay');
const audit = process.argv.includes('--ui-audit') ? require('./ui-audit.cjs') : null;
if (audit) audit.configure(app);
const testProfiles = path.join(os.tmpdir(), 'doal-companion-test');
fs.mkdirSync(testProfiles, { recursive: true });
const profile = path.join(
  testProfiles,
  process.env.DOAL_TEST_PROFILE ||
    path.basename(fs.mkdtempSync(path.join(testProfiles, 'profile-'))),
);
assert(
  /^profile-[a-zA-Z0-9-]+$/.test(path.basename(profile)) &&
    path.dirname(profile) === testProfiles,
);
fs.mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
app.setAppPath(root);
const server = replay
  ? JSON.parse(fs.readFileSync(path.join(profile, 'servers.json')))[0]
  : { id: randomUUID(), name: process.argv.includes('--docs') ? 'Northwoods Survival' : 'Test world', path: path.join(profile, 'world') };
if (!replay) {
  fs.mkdirSync(server.path);
  if(audit) audit.seed(server,profile);
  fs.writeFileSync(path.join(server.path, 'paper-1.20.4.jar'), '');
  const other = {
    id: randomUUID(),
    name: 'Vanilla',
    path: path.join(profile, 'other'),
  };
  fs.mkdirSync(other.path);
  fs.writeFileSync(path.join(other.path, 'server.jar'), '');
  fs.writeFileSync(
    path.join(profile, 'servers.json'),
    JSON.stringify([server, other]),
  );
}
fs.mkdirSync(path.join(base, 'account-security'), { recursive: true });
for (const file of ['accounts.cjs', 'sessions.cjs']) {
  fs.copyFileSync(path.join(root, 'account-security', file), path.join(base, 'account-security', file));
}
const sources=fs.readdirSync(path.join(root,'src')).filter(file=>file.endsWith('.ts')&&!file.endsWith('.d.ts'))
for(const source of sources){
  const name=source.slice(0,-3)
  const src = fs.readFileSync(path.join(root, 'src', name + '.ts'), 'utf8');
  const compiled = ts.transpileModule(src, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;
  fs.writeFileSync(
    path.join(
      build,
      name +
        (['main','preload'].includes(name)?'.cjs':'.js'),
    ),
    compiled.replace(/(require\(["']\.\/[^"']+)\.ts(["']\))/g, '$1.js$2').replace(
      'new electron_1.BrowserWindow({',
      'new electron_1.BrowserWindow({show:false,',
    ),
  );
}
global.MAIN_WINDOW_VITE_DEV_SERVER_URL = '';
global.MAIN_WINDOW_VITE_NAME = 'test';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (error) => {
  console.error(error);
  app.exit(1);
};
setTimeout(() => fail('Smoke test timeout'), audit || process.argv.includes('--soak') ? 220000 : process.argv.includes('--live-player') ? 210000 : process.argv.includes('--fabric') ? 100000 : 45000).unref();
app.once('browser-window-created', (_, win) => {
  win.webContents.once('did-finish-load', () =>
    test(win).then(() => {
      console.log(
        process.argv.includes('--engine')
          ? 'Engine smoke passed'
          : 'Companion smoke passed',
      );
      app.quit();
    }, fail),
  );
});
async function test(win) {
  const js = (code) => win.webContents.executeJavaScript(code).catch(error => {
    throw new Error(`Renderer script failed: ${error.message}`);
  });
  const pollMs = process.argv.includes('--soak')||process.argv.includes('--profile') ? 10 : 100;
  async function until(code, timeout = 9000) {
    for (let i = 0; i < timeout / pollMs; i++) {
      if (await js(code)) return;
      await delay(pollMs);
    }
    throw Error(
      code + ' failed: ' + (await js('document.body.innerText.slice(-450)')),
    );
  }
  const owner = { name: 'Smoke owner', password: 'smoke-test-password' };
  const profiling = process.argv.includes('--profile');
  if (profiling) win.showInactive();
  const status = await js("window.doal.accountAction('status')");
  if (replay) assert.equal(status.account?.name, owner.name);
  else {
    assert.equal(status.initialized, false);
    await assert.rejects(js('window.doal.getServers()'), /Sign in/);
    await until("!!document.querySelector('.account-welcome form')");
    if(audit) await audit.setup({win,js});
    await js(
      '(() => {const form = document.querySelector(".account-welcome form");' +
      'form.elements.name.value = ' + JSON.stringify(owner.name) + ';' +
      'form.elements.password.value = ' + JSON.stringify(owner.password) + ';form.requestSubmit()})()',
    );
    await until("document.querySelector('.top-navigation') !== null");
  }
  if (process.argv.includes('--native-forge') || process.argv.includes('--native-neoforge'))
    return require('./native-install.cjs')({js,server,loader:process.argv.includes('--native-forge')?'forge':'neoforge'});
  if (process.argv.includes('--live-player')) return require('./live-player.cjs')({ js, server, owner, win });
  if (process.argv.includes('--fabric')) return require('./fabric.cjs')({ js, until, server });
  if (process.argv.includes('--accounts'))
    return require('./accounts.cjs')({ js, until, server, profile, replay, owner, win });
  await until("!!document.querySelector('.server-row-button')");
  if(process.argv.includes('--docs'))return require('./docs-captures.cjs')({win,js,until,profile});
  if(process.argv.includes('--soak'))return require('./navigation-soak.cjs')({win,js,until});
  if(audit) return audit.run({win,js,until,server,owner,profile});
  if (profiling) return require('./profile.cjs')({win, js, server, replay, started});
  if (process.argv.includes('--dashboard')) return require('./dashboard.cjs')({js, until});
  await js("document.querySelector('.server-row-button').click()");
  await until("!!document.querySelector('.server-management-tab')");
  if(process.argv.includes('--players'))return require('./players.cjs')({js,until,server,profile,replay});
  if (process.argv.includes('--engine'))
    return require('./engine.cjs')({ js, until, server, profile, replay, build });
  await js(
    "[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Companion').click()",
  );
  await until(
    "!!document.querySelector('.companion button:enabled') && document.body.innerText.includes('Offline')",
  );
  const other = JSON.parse(
    fs.readFileSync(path.join(profile, 'servers.json')),
  )[1];
  assert.match(
    await js(
      "window.doal.installCompanionPlugin('" +
        other.id +
        "').catch(e=>String(e))",
    ),
    /Select Paper, Purpur, Fabric/,
  );
  if (!replay) {
    await js(
      "window.confirm=()=>true;[...document.querySelectorAll('.companion button')].find(b=>b.textContent.trim().endsWith('Companion') && !b.disabled).click()",
    );
    await until("document.body.innerText.includes('Installed 1.1.0')");
  }
  const cfg = await js('window.doal.getCompanionConfig()');
  assert(!('token' in cfg));
  const saved = JSON.parse(
    fs.readFileSync(path.join(profile, 'companion-v2.json')),
  );
  assert.equal(saved.port, cfg.port);
  const dir = path.join(server.path, 'plugins/DOALCompanion');
  const yaml = fs.readFileSync(path.join(dir, 'config.yml'), 'utf8');
  assert(yaml.includes(cfg.baseUrl));
  assert.equal(
    await js(
      "window.doal.readServerTextFile('" +
        server.id +
        "','plugins/DOALCompanion/config.yml').then(r=>r.ok)",
    ),
    false,
  );
  const token = yaml.match(/token: "([a-f0-9]+)"/)[1];
  assert(token !== saved.token);
  if (!replay) {
    const jar = path.join(server.path, 'plugins/DOALCompanion.jar');
    const original = fs.readFileSync(jar);
    fs.appendFileSync(jar, 'previous test version');
    const prior = fs.readFileSync(jar);
    const rename = fs.promises.rename;
    try {
      fs.promises.rename = async (from, to) => {
        if (to === path.join(dir, 'config.yml'))
          throw Error('Test write interruption');
        return rename(from, to);
      };
      assert.match(
        await js(
          "window.doal.installCompanionPlugin('" +
            server.id +
            "').catch(e=>String(e))",
        ),
        /Test write interruption/,
      );
    } finally {
      fs.promises.rename = rename;
    }
    assert(fs.readFileSync(jar).equals(prior));
    assert(fs.readFileSync(path.join(dir, 'config.yml'), 'utf8') === yaml);
    await js("[...document.querySelectorAll('.companion button')].find(b=>b.textContent.trim().endsWith('Companion') && !b.disabled).click()");
    await until("document.body.innerText.includes('Installed. Start')");
    assert(fs.readFileSync(jar).equals(original));
    assert(
      fs.readdirSync(dir).some((name) => name.startsWith('config.yml.backup-')),
    );
  }
  const headers = {
    'X-DOAL-Server': server.id,
    'X-DOAL-Session': randomUUID(),
    Authorization: 'Bearer ' + token,
  };
  const http = (route, body, h = headers) =>
    fetch(cfg.baseUrl + '/v1/' + route, {
      headers: h,
      method: body ? 'POST' : 'GET',
      body: body && JSON.stringify({ serverId: server.id, ...body }),
    });
  assert.equal(
    (
      await http(
        'heartbeat',
        { serverId: other.id },
        { ...headers, 'X-DOAL-Server': other.id },
      )
    ).status,
    401,
  );
  assert.equal((await http('heartbeat', {}, {})).status, 401);
  assert.equal((await http('heartbeat', { serverId: 'wrong' })).status, 400);
  assert.equal(
    (
      await http('heartbeat', {
        pluginVersion: '1.1.0',
        playersOnline: 1,
        tps: 19.8,
        mspt: 10,
        players: [
          {
            name: 'Alex',
            uuid: randomUUID(),
            world: 'world',
            inventory: [{ item: 'STONE', amount: 3, slot: 0 }],
          },
        ],
      })
    ).status,
    200,
  );
  await until(
    "document.body.innerText.includes('19.8 TPS') && [...document.querySelectorAll('.companion details')].some(row=>row.textContent.includes('stone'))",
  );
  await js(
    "[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Save players')).click()",
  );
  await delay(200);
  const poll = async (h) =>
    (await (await http('commands?serverId=' + server.id, null, h)).json())
      .commands;
  const [cmd] = await poll();
  assert.equal(cmd.type, 'save_all');
  assert.equal((await poll())[0].id, cmd.id);
  assert.equal(
    (await poll({ ...headers, 'X-DOAL-Session': randomUUID() })).length,
    0,
  );
  await http('ack', { id: cmd.id, ok: true });
  assert.equal((await poll()).length, 0);
  await until("document.body.innerText.includes('Plugin confirmed save all')");
  if (replay) return;
  const timeout = await js(
    "window.doal.sendCompanionCommand('" + server.id + "','save_all')",
  );
  assert.equal(timeout.ok, false);
  assert.match(timeout.error, /acknowledgment/);
  assert.equal((await poll()).length, 0);
  await until("document.body.innerText.includes('Offline')");
}
const started = performance.now();
require(path.join(build, 'main.cjs'));
