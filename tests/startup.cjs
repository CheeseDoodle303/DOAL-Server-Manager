const { spawn } = require('node:child_process');
const { writeFileSync, mkdtempSync, mkdirSync, existsSync, readFileSync } = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

const root = path.resolve(__dirname, '..');
const dev = process.argv.includes('--dev');
const temp = path.join(os.tmpdir(), 'doal-startup-test');
mkdirSync(temp, { recursive: true });
const profile = mkdtempSync(path.join(temp, 'profile-'));
const appExe = path.join(process.env.DOAL_ARTIFACT_ROOT || path.join(root, 'out'), 'doal-win32-x64', 'doal.exe');
const forge = path.join(root, 'node_modules', '@electron-forge', 'cli', 'dist', 'electron-forge.js');
const args = ['--user-data-dir=' + profile, '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1'];

async function retry(check, message) {
  for (let i = 0; i < 150; i++) {
    const result = await check().catch(() => undefined);
    if (result) return result;
    await delay(100);
  }
  throw Error(message);
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    socket.addEventListener('error', reject);
    socket.addEventListener('message', ({ data }) => {
      const reply = JSON.parse(data);
      const waiter = pending.get(reply.id);
      if (waiter) {
        pending.delete(reply.id);
        if (reply.error) waiter.reject(Error(reply.error.message));
        else waiter.resolve(reply.result);
      }
    });
    socket.addEventListener('open', () => resolve({
      socket,
      send(method, params) {
        return new Promise((resolve, reject) => {
          pending.set(++id, { resolve, reject });
          socket.send(JSON.stringify({ id, method, params }));
        });
      },
    }));
  });
}

async function test(replay) {
  const debugFile = path.join(profile, 'DevToolsActivePort');
  const oldDebug = existsSync(debugFile) ? readFileSync(debugFile, 'utf8') : '';
  const child = dev
    ? spawn(process.execPath, [forge, 'start', '--', ...args], { cwd: root, windowsHide: true })
    : spawn(appExe, args, { cwd: root, windowsHide: true });
  let log = '';
  child.stdout.on('data', chunk => log += chunk);
  child.stderr.on('data', chunk => log += chunk);
  let spawnError;
  child.once('error',error => {spawnError = error;});
  const exited = new Promise(resolve => child.once('exit', resolve));
  let ui;
  let endpoint;
  try {
    await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject)});
    const port = await retry(async () => {
      const debug = readFileSync(debugFile, 'utf8');
      return debug !== oldDebug && Number(debug.split(/\r?\n/)[0]);
    }, 'DevTools endpoint did not start.');
    endpoint = 'http://127.0.0.1:' + port;
    const page = await retry(async () => {
      const tabs = await fetch(endpoint + '/json/list').then(result => result.json());
      return tabs.find(tab => tab.type === 'page' && tab.title === 'DOAL Server Management');
    }, 'App window did not start.');
    ui = await connect(page.webSocketDebuggerUrl);
    const evaluate = async expression => {
      const response = await ui.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description ?? 'Evaluation failed');
      return response.result.value;
    };
    const shot=async name=>{
      if(!process.argv.includes('--capture'))return;
      const directory=path.join(root,'.cache','startup-ui',path.basename(profile));
      mkdirSync(directory,{recursive:true});
      await delay(350);
      const image=await ui.send('Page.captureScreenshot',{format:'png'});
      writeFileSync(path.join(directory,name+'.png'),Buffer.from(image.data,'base64'));
    };
    if (!replay) {
      await retry(() => evaluate('!!document.querySelector(".account-welcome form")'), 'Account setup did not appear.');
      await shot('welcome');
      await evaluate(`(() => {
        const form = document.querySelector('.account-welcome form');
        form.elements.name.value = 'Startup owner';
        form.elements.password.value = 'startup-test-password';
        form.requestSubmit();
      })()`);
    }
    await retry(() => evaluate('!!document.querySelector(".top-navigation")'), 'Desktop did not open.');
    const state = await evaluate("window.doal.accountAction('status')");
    assert.equal(state.account.name, 'Startup owner');
    assert.equal(state.account.passwordHash, undefined);
    assert.deepEqual(await evaluate('window.doal.getServers()'), []);
    if(process.argv.includes('--capture')){
      await shot(replay?'reopened-dashboard':'dashboard');
      await evaluate("[...document.querySelectorAll('.top-tab')].find(b=>b.innerText==='Settings').click()");
      await retry(()=>evaluate("document.body.innerText.includes('Close to system tray')"),'Settings did not load.');
      await evaluate("window.scrollTo(0,document.documentElement.scrollHeight)");
      await shot(replay?'reopened-settings':'settings');
    }
    const browser = await connect((await fetch(endpoint + '/json/version').then(r => r.json())).webSocketDebuggerUrl);
    void browser.send('Browser.close').catch(() => {});
    await Promise.race([exited, delay(5000)]);
    browser.socket.close();
  } catch (error) {
    console.error(log);
    throw error;
  } finally {
    ui?.socket.close();
    if (endpoint && child.exitCode == null) {
      try {
        const version = await fetch(endpoint + '/json/version', { signal: AbortSignal.timeout(1000) }).then(r => r.json());
        const browser = await connect(version.webSocketDebuggerUrl);
        void browser.send('Browser.close').catch(() => {});
        await Promise.race([exited, delay(2000)]);
        browser.socket.close();
      } catch {}
    }
    if (!spawnError && child.exitCode == null) child.kill();
  }
}

(async () => {
  await test(false);
  if (!dev) await test(true);
  console.log(dev ? 'Forge development startup and owner setup passed' : 'Packaged Windows startup, owner setup and restart persistence passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
