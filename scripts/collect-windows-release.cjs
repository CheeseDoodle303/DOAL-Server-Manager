const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const path = require('node:path');

const version = require('../package.json').version;
const artifactRoot = path.resolve(process.env.DOAL_ARTIFACT_ROOT || 'out');
const appFolder = path.join(artifactRoot, 'doal-win32-x64');
const installerFolder = path.join(artifactRoot, 'make', 'squirrel.windows', 'x64');

async function hash(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { windowsHide: true, encoding: 'utf8', ...options });
  if (result.error) throw result.error;
  if (result.status) throw Error(command + ' failed: ' + result.stderr);
  return result.stdout.trim();
}

async function collect() {
  if (process.platform !== 'win32') throw Error('Run collection against the Windows x64 output on Windows.');
  const commit = run('git', ['rev-parse', 'HEAD']);
  assert.match(commit, /^[a-f0-9]{40}$/);
  assert.equal(run('git', ['status', '--porcelain', '--untracked-files=normal']), '', 'Collect from the committed release source.');
  const output = await fs.mkdtemp(path.join(artifactRoot, 'doal-' + version + '-'));
  const portable = 'DOAL-' + version + '-windows-x64-portable.zip';
  const setup = 'DOAL-' + version + '-windows-x64-setup.exe';
  await fs.copyFile(path.join(installerFolder, 'doal-' + version + ' Setup.exe'), path.join(output, setup));
  const sourceDateEpoch = Number(run('git', ['show', '-s', '--format=%ct', 'HEAD']));
  await require('./reproducible-portable.cjs').createPortableArchive(appFolder, path.join(output, portable), sourceDateEpoch);
  try {
    const reproduction = JSON.parse(await fs.readFile(path.join(artifactRoot, 'REPRODUCIBILITY.json'), 'utf8'));
    if (reproduction.sourceCommit === commit && reproduction.portableArchive &&
        reproduction.portableArchive.first !== await hash(path.join(output, portable))) {
      throw Error('Final portable archive differs from the verified reproducibility result.');
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const entries = run('tar.exe', ['-t', '-f', path.join(output, portable)]).split(/\r?\n/);
  assert(entries.includes('doal-win32-x64/doal.exe'), 'Portable executable is missing.');
  assert(entries.includes('doal-win32-x64/resources/THIRD-PARTY-LICENSES.txt'), 'Portable notices are missing.');
  const runtime = await fs.readdir(path.join(appFolder, 'resources'));
  assert(runtime.filter(name => name.endsWith('.jar')).length === 4, 'Expected four Companions.');
  const checksumLines = [];
  for (const name of [setup, portable]) checksumLines.push(await hash(path.join(output, name)) + '  ' + name);
  await fs.writeFile(path.join(output, 'SOURCE.txt'), 'DOAL ' + version + '\nSource commit ' + commit + '\nWindows x64 prerelease candidate\n', { flag: 'wx' });
  await require('./build-provenance.cjs').writeBuildProvenance(output,
    [path.join(output, setup), path.join(output, portable), path.join(installerFolder, 'doal-' + version + '-full.nupkg')], artifactRoot);
  // These records are written after the binary hashes and do not hash themselves.
  for (const name of ['SOURCE.txt', 'BUILD-PROVENANCE.json']) checksumLines.push(await hash(path.join(output, name)) + '  ' + name);
  await fs.writeFile(path.join(output, 'SHA256SUMS.txt'), checksumLines.join('\n') + '\n', {flag: 'wx'});
  console.log(output);
  console.log(checksumLines.join('\n'));
}

collect().catch(error => { console.error(error.message); process.exitCode = 1; });
