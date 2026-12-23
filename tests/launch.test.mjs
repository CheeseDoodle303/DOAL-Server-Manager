import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { launchStore, validateLaunch, probeJava } from '../src/launch.ts';
import { paperVersions, installDownload } from '../src/software.ts';

const options = {
  minMemoryGb: 1,
  maxMemoryGb: 3,
  javaPath: '',
  jvmArgs: '-XX:+UseG1GC -XX:MaxGCPauseMillis=150',
};
test('heap bounds and JVM arguments', () => {
  assert.deepEqual(validateLaunch(options), [
    '-Xms1G',
    '-Xmx3G',
    '-XX:+UseG1GC',
    '-XX:MaxGCPauseMillis=150',
  ]);
  for (const jvmArgs of [
    '-jar other.jar',
    '@file',
    '-Xmx8G',
    '-XX:+UseG1GC -XX:+UseParallelGC',
    '-XX:+UseG1GC\n-XX:+AlwaysPreTouch',
  ])
    assert.throws(() => validateLaunch({ ...options, jvmArgs }));
  for (const minMemoryGb of [0, 4, 1.5, Infinity])
    assert.throws(() => validateLaunch({ ...options, minMemoryGb }));
});
test('per-server isolation and corrupt profile preservation', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'doal-launch-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const a = launchStore(dir, 'a');
  await a.save(options);
  assert.deepEqual(await a.read(), options);
  assert.equal((await launchStore(dir, 'b').read()).jvmArgs, '');
  const folder = path.join(dir, 'launch');
  const file = path.join(folder, (await fs.readdir(folder))[0]);
  await fs.writeFile(file, 'invalid');
  await assert.rejects(a.read(), /preserved/);
  assert.equal(await fs.readFile(file, 'utf8'), 'invalid');
  assert.equal(
    (await probeJava(path.join(dir, 'missing-java.exe'))).installed,
    false,
  );
});
test('Paper version groups and older flat version maps', () => {
  assert.deepEqual(
    paperVersions({ '1.20': ['1.20.4', '1.20.6'], 1.21: ['1.21.1'] }),
    ['1.21.1', '1.20.6', '1.20.4'],
  );
  assert.deepEqual(paperVersions({ '1.20.4': {}, '1.20.6': {} }), [
    '1.20.6',
    '1.20.4',
  ]);
});
test('broken downloads leave no partial files', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'doal-download-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const data = Buffer.alloc(10240);
  data.writeUInt32LE(0x04034b50);
  for (const response of [
    new Response(null, { status: 503 }),
    new Response(data),
    new Response('bad'),
  ]) {
    await assert.rejects(
      installDownload(dir, { fileName: 'server.jar' }, response),
    );
  }
  await assert.rejects(
    installDownload(dir, { fileName: '../bad.jar' }, new Response(data)),
  );
  assert.deepEqual(await fs.readdir(dir), []);
});
