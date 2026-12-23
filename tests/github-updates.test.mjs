import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { githubFeed } from '../src/githubUpdates.ts';

async function fixture(t) {
  const temp = await mkdtemp(join(tmpdir(), 'doal-feed-test-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const key = publicKey
    .export({ format: 'der', type: 'spki' })
    .toString('base64');
  const contents = Buffer.from('Squirrel test fixture');
  const sha256 = createHash('sha256').update(contents).digest('hex');
  const size = contents.length;
  const message = JSON.stringify([
    'CheeseDoodle303/DOAL-Server-Manager',
    'win32-x64',
    '1.0.2',
    sha256,
    size,
  ]);
  const signature = sign(null, Buffer.from(message), privateKey).toString(
    'base64',
  );
  const filename = 'doal-1.0.2-full.nupkg';
  const config = {
    temp,
    contents,
    filename,
    manifest: { sha256, size, signature },
    release: {
      tag_name: 'v1.0.2',
      draft: false,
      prerelease: false,
      assets: [
        { name: filename, id: 1, state: 'uploaded', size },
        { name: 'doal-update.json', id: 2, state: 'uploaded' },
      ],
    },
    calls: [],
    redirect: 'https://release-assets.githubusercontent.com/example',
    check: (version = '1.0.1', signal) =>
      githubFeed(version, key, 'fixture', temp, signal),
  };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    url = new URL(url);
    config.calls.push(url.pathname);
    if (url.host === 'release-assets.githubusercontent.com') {
      assert.equal(options.headers, undefined);
      assert.equal(options.redirect, 'error');
      return new Response(config.contents);
    }
    assert.equal(url.host, 'api.github.com');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.equal(options.redirect, 'manual');
    if (url.pathname.endsWith('/latest')) return Response.json(config.release);
    if (url.pathname.endsWith('/assets/2'))
      return Response.json(config.manifest);
    if (url.pathname.endsWith('/assets/1'))
      return Response.redirect(config.redirect, 302);
    assert.fail('Unexpected request');
  });
  return config;
}

test('a signed newer full release creates a matching local feed without forwarding private access', async (t) => {
  const f = await fixture(t);
  const folder = await f.check();
  assert.deepEqual(await readFile(join(folder, f.filename)), f.contents);
  assert.equal(
    await readFile(join(folder, 'RELEASES'), 'utf8'),
    createHash('sha1').update(f.contents).digest('hex') +
      ' ' +
      f.filename +
      ' ' +
      f.contents.length +
      '\n',
  );
});
test('GitHub update rejects prereleases, drafts, noncanonical and downgraded releases before asset requests', async (t) => {
  const f = await fixture(t);
  for (const version of [
    '1.0.2',
    '1.0.2+metadata',
    '1.0.3-rc.1',
    '1.1.0',
    '2.0.0',
  ])
    assert.equal(await f.check(version), undefined);
  for (const bad of [
    { draft: true },
    { prerelease: true },
    { tag_name: 'v1.0.2-rc.1' },
    { tag_name: 'v1.0.02' },
  ]) {
    const original = f.release;
    f.release = { ...original, ...bad };
    await assert.rejects(f.check());
    f.release = original;
  }
  assert(f.calls.every((p) => p.endsWith('/latest')));
});
test('a prerelease installation can upgrade to the corresponding signed stable release', async (t) => {
  const f = await fixture(t);
  const folder = await f.check('1.0.2-rc.1');
  assert.deepEqual(await readFile(join(folder, f.filename)), f.contents);
});
test('GitHub rejects a signed manifest copied to a different version', async (t) => {
  const f = await fixture(t);
  f.release.tag_name = 'v1.0.3';
  f.release.assets[0].name = 'doal-1.0.3-full.nupkg';
  await assert.rejects(f.check(), /Invalid GitHub release/);
  assert.equal(f.calls.length, 2);
  assert.deepEqual(await readdir(f.temp), []);
});
test('GitHub update rejects wrong signatures, corrupt, oversized or truncated packages and unsafe redirects', async (t) => {
  const f = await fixture(t);
  const manifest = f.manifest;
  f.manifest = { ...manifest, signature: 'untrusted' };
  await assert.rejects(f.check());
  assert.equal(f.calls.length, 2);
  f.manifest = manifest;
  const contents = f.contents;
  for (const bad of [
    Buffer.alloc(contents.length),
    Buffer.alloc(contents.length + 1),
    contents.subarray(2),
  ]) {
    f.contents = bad;
    await assert.rejects(f.check());
  }
  f.contents = contents;
  f.redirect = 'https://example.org/file';
  await assert.rejects(f.check());
  assert.deepEqual(await readdir(f.temp), []);
});
test('GitHub update cancels staging when an update check is aborted', async (t) => {
  const f = await fixture(t);
  const controller = new AbortController();
  const original = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (new URL(url).pathname.endsWith('/assets/1')) {
      controller.abort();
      options.signal.throwIfAborted();
    }
    return original(url, options);
  });
  await assert.rejects(f.check('1.0.1', controller.signal), {
    name: 'AbortError',
  });
  assert.deepEqual(await readdir(f.temp), []);
});
test('release tooling signs the matching Squirrel artifact and preserves an existing manifest', async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'doal-signer-test-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const output = join(project, 'out', 'make', 'squirrel.windows', 'x64');
  await mkdir(output, { recursive: true });
  await mkdir(join(project, 'scripts'));
  await mkdir(join(project, 'src'));
  const script = join(project, 'scripts', 'sign-update.mjs');
  await copyFile(
    new URL('../scripts/sign-update.mjs', import.meta.url),
    script,
  );
  await copyFile(
    new URL('../src/githubUpdates.ts', import.meta.url),
    join(project, 'src', 'githubUpdates.ts'),
  );
  const version = '1.0.2';
  await writeFile(
    join(project, 'package.json'),
    JSON.stringify({ version, type: 'module' }),
  );
  const packageName = `doal-${version}-full.nupkg`;
  const contents = Buffer.from('package fixture');
  const size = contents.length;
  const sha256 = createHash('sha256').update(contents).digest('hex');
  const squirrelHash = createHash('sha1').update(contents).digest('hex');
  await writeFile(join(output, packageName), contents);
  await writeFile(
    join(output, 'RELEASES'),
    `${squirrelHash} ${packageName} ${size}\n`,
  );
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const run = () =>
    spawnSync(process.execPath, [script], {
      input: privateKey.export({ type: 'pkcs8', format: 'pem' }),
      env: {
        ...process.env,
        DOAL_UPDATE_PUBLIC_KEY: publicKey
          .export({ type: 'spki', format: 'der' })
          .toString('base64'),
      },
    });
  assert.equal(run().status, 0);
  const file = join(output, 'doal-update.json');
  const manifest = await readFile(file, 'utf8');
  const signed = JSON.parse(manifest);
  assert.equal(signed.sha256, sha256);
  assert.equal(signed.size, size);
  const payload = JSON.stringify([
    'CheeseDoodle303/DOAL-Server-Manager',
    'win32-x64',
    version,
    sha256,
    size,
  ]);
  assert(
    verify(
      null,
      Buffer.from(payload),
      publicKey,
      Buffer.from(signed.signature, 'base64'),
    ),
  );
  assert.notEqual(run().status, 0);
  assert.equal(await readFile(file, 'utf8'), manifest);
  await rm(file);
  await writeFile(join(output, packageName), 'mismatched file');
  assert.notEqual(run().status, 0);
  await assert.rejects(readFile(file), { code: 'ENOENT' });
});
