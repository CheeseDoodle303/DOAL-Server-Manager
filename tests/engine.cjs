const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');

module.exports = async function testEngine({
  js,
  until,
  server,
  profile,
  replay,
  build,
}) {
  const id = JSON.stringify(server.id);
  const click = async (label) => {
    const find =
      "[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===" +
      JSON.stringify(label) +
      '&&!b.disabled)';
    await until('!!' + find);
    await js(find + '.click()');
  };
  const shown = (text) =>
    until('document.body.innerText.includes(' + JSON.stringify(text) + ')');
  const settings = () => js('window.doal.getLaunchSettings(' + id + ')');
  const setValue = (selector, value) =>
    js(
      '(()=>{const e=document.querySelector(' +
        JSON.stringify(selector) +
        ");Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e," +
        JSON.stringify(value) +
        ");e.dispatchEvent(new Event(e.tagName==='INPUT'?'input':'change',{bubbles:true}))})()",
    );
  const state = (name) =>
    until(
      'window.doal.getServerStatus(' +
        id +
        ").then(r=>r.state==='" +
        name +
        "')",
    );
  if (replay) {
    assert.equal((await settings()).jvmArgs, '-XX:ActiveProcessorCount=2');
    assert.deepEqual(
      (await js('window.doal.getConsoleCommandData(' + id + ')')).history.slice(
        0,
        2,
      ),
      ['crash', 'list'],
    );
    assert(
      (await js('window.doal.getInstalledServerJars(' + id + ')')).jars.some(
        (j) => j.active && j.fileName === 'server-vanilla-1.20.4.jar',
      ),
    );
    assert.equal(
      (await settings()).requirements['server-vanilla-1.20.4.jar'].major,
      17,
    );
    const api = require('electron').dialog;
    const previous = api.showSaveDialog;
    const messageBox = api.showMessageBox;
    const openDialog = api.showOpenDialog;
    try {
      const folder = path.join(profile, 'Fresh');
      api.showSaveDialog = async () => ({ canceled: false, filePath: folder });
      const created = await js('window.doal.addExistingServer(true)');
      assert(fs.statSync(folder).isDirectory());
      const sid = JSON.stringify(created.server.id);
      assert.equal(
        (await js('window.doal.renameServer(' + sid + ',"Updated")')).server
          .name,
        'Updated',
      );
      fs.copyFileSync(
        path.join(profile, 'fixture.jar'),
        path.join(folder, 'fixture.jar'),
      );
      fs.writeFileSync(path.join(folder, 'eula.txt'), 'eula=true\n', {
        flag: 'wx',
      });
      const java = await require(
        path.join(build, 'launch.js'),
      ).javaExecutable('');
      api.showOpenDialog = async () => ({ canceled: false, filePaths: [java] });
      assert.equal(
        (await js('window.doal.chooseJava(' + sid + ',false)')).javaPath,
        java,
      );
      const starts = await js(
        'Promise.all([' +
          [id, sid]
            .map((key) => 'window.doal.startServer(' + key + ',{retryLimit:0})')
            .join(',') +
          '])',
      );
      assert(starts.every((r) => r.ok));
      const statuses = await js('window.doal.getServerStatuses()');
      assert.equal(statuses.filter((s) => s.state === 'running').length, 2);
      api.showMessageBox = async () => ({ response: 0 });
      await js('window.doal.forceStop(' + sid + ')');
      assert.equal(
        (await js('window.doal.getServerStatus(' + sid + ')')).state,
        'running',
      );
      api.showMessageBox = async () => ({ response: 1 });
      await js('window.doal.forceStop(' + sid + ')');
      await until(
        'window.doal.getServerStatus(' + sid + ").then(s=>s.state==='stopped')",
      );
      assert.equal(
        (await js('window.doal.getServerStatus(' + id + ')')).state,
        'running',
      );
      await js('window.doal.stopServer(' + id + ')');
      const moved = path.join(profile, 'Moved');
      fs.renameSync(folder, moved);
      api.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [moved],
      });
      assert.equal(
        (await js('window.doal.reconnectServer(' + sid + ')')).server.path,
        moved,
      );
      assert.equal(
        (await js('window.doal.removeServer(' + sid + ')')).ok,
        true,
      );
      assert(fs.statSync(path.join(moved, 'fixture.jar')).isFile());
      console.log(
        'Concurrent processes, force stop, custom Java and folder reconnection passed',
      );
    } finally {
      api.showMessageBox = messageBox;
      api.showOpenDialog = openDialog;
      api.showSaveDialog = previous;
    }
    return;
  }
  const jar = path.join(profile, 'fixture.jar');
  execFileSync(
    'javac',
    ['-d', profile, path.resolve('tests/TestServer.java')],
    { windowsHide: true },
  );
  execFileSync('java', ['-cp', profile, 'TestServer', 'build', jar], {
    windowsHide: true,
  });
  const data = fs.readFileSync(jar);
  const hash = createHash('sha1').update(data).digest('hex');
  const previous = global.fetch;
  let bad = true;
  global.fetch = async (url) => {
    if (url === 'https://fixture.invalid/jar') return new Response(data);
    if (url === 'https://fixture.invalid/manifest')
      return Response.json({
        downloads: {
          server: {
            url: 'https://fixture.invalid/jar',
            sha1: bad ? '0'.repeat(40) : hash,
          },
        },
        javaVersion: { majorVersion: 17 },
      });
    if (url.endsWith('version_manifest_v2.json'))
      return Response.json({
        versions: [
          {
            type: 'release',
            id: '1.20.4',
            url: 'https://fixture.invalid/manifest',
          },
        ],
      });
    return previous(url);
  };
  try {
    await click('Software');
    await click('Load versions');
    await shown('1 versions from Mojang');
    await setValue('[aria-label="Software version"]', '1.20.4');
    await click('Install version');
    await shown('checksum mismatch');
    assert.deepEqual(fs.readdirSync(server.path), ['paper-1.20.4.jar']);
    bad = false;
    await click('Install version');
    await shown('Checksum verified');
    const row =
      "[...document.querySelectorAll('.companion-row')].find(e=>e.textContent.includes('server-vanilla-1.20.4.jar'))";
    await until('!!' + row);
    await js('void (window.confirm=()=>true)');
    await js(row + ".querySelector('button').click()");
    await shown('Next launch will use');
    await click('Install version');
    await shown('already installed');
  } finally {
    global.fetch = previous;
  }
  // Only this generated echo fixture is launched. No real Minecraft server is used.
  fs.writeFileSync(path.join(server.path, 'eula.txt'), 'eula=true\n', {
    flag: 'wx',
  });
  await click('Console');
  await js("document.querySelector('.launch-settings').open=true");
  await setValue('[aria-label="JVM options"]', '-XX:ActiveProcessorCount=2');
  await click('Save launch settings');
  await shown('Settings saved.');
  assert.equal((await settings()).jvmArgs, '-XX:ActiveProcessorCount=2');
  await click('Start');
  await shown('Fixture ready CPU=2');
  const reject = await js(
    'window.doal.restartServer(' + id + ",{jvmArgs:'-jar other.jar'})",
  );
  assert.equal(reject.ok, false);
  await state('running');
  await js(
    "document.querySelectorAll('.console-options input[type=checkbox]')[2].click()",
  );
  await setValue('[aria-label="Server command"]', 'list');
  await click('Send');
  await shown('Echo list');
  await until(
    'window.doal.getConsoleCommandData(' +
      id +
      ").then(r=>r.history[0]==='list')",
  );
  await js(
    "document.querySelector('.console-command input').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}))",
  );
  await until(
    "document.querySelector('.console-command input').value==='list'",
  );
  await click('Restart');
  await until(
    "document.querySelector('.console-output').textContent.split('Fixture ready CPU=2').length===3",
  );
  await click('Stop');
  await state('stopped');
  await click('Start');
  await state('running');
  await setValue('[aria-label="Server command"]', 'crash');
  await click('Send');
  await state('error');
  assert.equal(
    (await js('window.doal.getServerStatus(' + id + ')')).exitCode,
    42,
  );
  await setValue('[aria-label="Crash retries"]', '1');
  await until('!!document.querySelector(\'[aria-label="Retry delay"]\')');
  await setValue('[aria-label="Retry delay"]', '5');
  await click('Start');
  await state('running');
  async function crash() {
    await setValue('[aria-label="Server command"]', 'crash');
    await click('Send');
  }
  await crash();
  await shown('Restart 1 of 1 in 5s');
  await click('Stop');
  await state('stopped');
  await click('Start');
  await state('running');
  await crash();
  await state('starting');
  await state('running');
  await crash();
  await state('error');
  fs.mkdirSync(path.join(server.path, 'logs'));
  fs.writeFileSync(
    path.join(server.path, 'logs', 'test.log.gz'),
    require('node:zlib').gzipSync(
      'x'.repeat(50100) + ' UnsupportedClassVersionError',
    ),
  );
  await js(
    "[...document.querySelectorAll('summary')].find(el=>el.textContent.includes('Historical logs')).click()",
  );
  await until(
    'document.querySelector(\'[aria-label="Diagnostic log"]\').options.length===2',
  );
  const log = await js(
    'document.querySelector(\'[aria-label="Diagnostic log"]\').options[1].value',
  );
  await setValue('[aria-label="Diagnostic log"]', log);
  await shown('Choose a newer Java');
  await shown('Showing the end of this log');
  assert.equal(
    (await js('window.doal.readServerDiagnosticLog(' + id + ",'eula.txt')")).ok,
    false,
  );
  console.log('Java lifecycle, console and diagnostics passed');
};
