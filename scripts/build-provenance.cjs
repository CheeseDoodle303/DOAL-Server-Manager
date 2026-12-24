const fs = require('node:fs/promises');
const {createReadStream} = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
exports.writeBuildProvenance = async function (output, artifacts, artifactRoot) {
  const git = (...args) => execFileSync('git', args, {encoding: 'utf8'}).trim();
  const sourceCommit = git('rev-parse', 'HEAD');
  if (process.env.GITHUB_SHA && process.env.GITHUB_SHA !== sourceCommit) throw Error('Workflow and checkout source commits differ.');
  const sourceDateEpoch = Number(git('show', '-s', '--format=%ct', 'HEAD'));
  const lockfiles = ['package-lock.json', 'companion-fabric/build-inputs.lock.json', 'companion-native/forge/generated-input.lock.json',
    ...['companion-plugin', 'companion-native/forge', 'companion-native/neoforge'].flatMap(project => [project + '/gradle.lockfile', project + '/gradle/verification-metadata.xml'])];
  const inputs = await Promise.all(lockfiles.map(async file => ({file, sha256: await digest(file)})));
  const outputs = await Promise.all(artifacts.map(async file => ({file: path.basename(file), sha256: await digest(file)})));
  const toolchains = {};
  for (const major of [17, 21, 25]) {
    const home = process.env['JAVA_HOME_' + major + '_X64'];
    if (!home) continue;
    const release = await fs.readFile(path.join(home, 'release'), 'utf8');
    toolchains['java' + major] = Object.fromEntries([...release.matchAll(/^(JAVA_RUNTIME_VERSION|IMPLEMENTOR)="([^"]+)"/gm)].map(match => [match[1], match[2]]));
  }
  let reproducibility = null;
  try { reproducibility = JSON.parse(await fs.readFile(path.join(artifactRoot, 'REPRODUCIBILITY.json'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (reproducibility?.sourceCommit !== sourceCommit) reproducibility = null;
  const pkg = JSON.parse(await fs.readFile('package.json', 'utf8'));
  const runId = process.env.GITHUB_RUN_ID;
  const repository = process.env.GITHUB_REPOSITORY || 'CheeseDoodle303/DOAL-Server-Manager';
  const report = {schemaVersion: 1, project: 'DOAL Server Management', version: pkg.version,
    source: {repository, commit: sourceCommit, tree: git('rev-parse', 'HEAD^{tree}'), sourceDateEpoch, ref: process.env.GITHUB_REF || null},
    workflow: runId ? {runId, attempt: process.env.GITHUB_RUN_ATTEMPT, event: process.env.GITHUB_EVENT_NAME,
      url: 'https://github.com/' + repository + '/actions/runs/' + runId} : null,
    environment: {platform: process.platform, architecture: process.arch, node: process.version,
      runnerImage: process.env.ImageOS || null, runnerImageVersion: process.env.ImageVersion || null, ...toolchains},
    inputs, outputs, reproducibility};
  await fs.writeFile(path.join(output, 'BUILD-PROVENANCE.json'), JSON.stringify(report, null, 2) + '\n', {flag: 'wx'});
};
