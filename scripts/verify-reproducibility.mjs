import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import portable from './reproducible-portable.cjs';
import extract from '@electron-internal/extract-zip';

const output = path.resolve(process.env.DOAL_ARTIFACT_ROOT || 'out');
const second = path.join(output, 'reproduction');
const version = JSON.parse(await fs.readFile('package.json', 'utf8')).version;
const companions = [
  'companion-plugin/build/libs/doal-companion-1.1.0.jar',
  'companion-fabric/doal-companion-fabric-live.jar',
  'companion-native/forge/build/libs/doal-companion-forge-1.20.1-1.0.0.jar',
  'companion-native/neoforge/build/libs/doal-companion-neoforge-1.21.1-1.0.0.jar',
];
async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function snapshot(directory, relative = '') {
  const result = {};
  for (const file of (await fs.readdir(path.join(directory, relative), {withFileTypes: true})).sort((a, b) => a.name.localeCompare(b.name))) {
    const name = path.posix.join(relative, file.name);
    if (file.isDirectory()) Object.assign(result, await snapshot(directory, name));
    else if (file.isFile()) result[name] = await digest(path.join(directory, name));
    else throw Error('Unexpected filesystem entry in packaged application.');
  }
  return result;
}
function run(file, args, environment = process.env) {
  const result = spawnSync(file, args, {env: environment, stdio: 'inherit', windowsHide: true});
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(file + ' failed with ' + result.status);
}
function gradle(homeVariable, javaVariable, project, gradleVersion) {
  const home = process.env[homeVariable], java = process.env[javaVariable];
  if (!home || !java) throw Error('Missing pinned Java/Gradle toolchain.');
  run(path.join(java, 'bin/java.exe'), ['-cp', path.join(home, 'lib', 'gradle-launcher-' + gradleVersion + '.jar'),
    'org.gradle.launcher.GradleMain', '-p', project, '--no-daemon', 'clean', 'build'], {...process.env, JAVA_HOME: java});
}
const before = await snapshot(path.join(output, 'doal-win32-x64'));
const firstJars = await Promise.all(companions.map(digest));
const firstInstaller = await digest(path.join(output, 'make/squirrel.windows/x64', 'doal-' + version + ' Setup.exe'));
const firstPackage = await digest(path.join(output, 'make/squirrel.windows/x64', 'doal-' + version + '-full.nupkg'));
gradle('DOAL_GRADLE_87', 'JAVA_HOME_17_X64', 'companion-plugin', '8.7');
gradle('DOAL_GRADLE_87', 'JAVA_HOME_17_X64', 'companion-native/forge', '8.7');
gradle('DOAL_GRADLE_8102', 'JAVA_HOME_21_X64', 'companion-native/neoforge', '8.10.2');
run(process.execPath, ['companion-fabric/build.cjs', path.resolve('.cache/ci-fabric'), process.env.JAVA_HOME_25_X64]);
const jarResults = await Promise.all(companions.map(async (file, index) => ({file, first: firstJars[index], second: await digest(file)})));
run(process.execPath, ['scripts/package-windows.mjs'], {...process.env, DOAL_ARTIFACT_ROOT: second});
run(process.execPath, ['scripts/make-windows.mjs', second, '--from-package']);
const after = await snapshot(path.join(second, 'doal-win32-x64'));
const changedPayloads = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(file => before[file] !== after[file]);
const secondInstaller = await digest(path.join(second, 'make/squirrel.windows/x64', 'doal-' + version + ' Setup.exe'));
const secondPackage = await digest(path.join(second, 'make/squirrel.windows/x64', 'doal-' + version + '-full.nupkg'));
const sourceDateEpoch = Number(process.env.SOURCE_DATE_EPOCH);
const firstPortable = path.join(output, 'reproduction-first-portable.zip');
const secondPortable = path.join(second, 'reproduction-second-portable.zip');
await portable.createPortableArchive(path.join(output, 'doal-win32-x64'), firstPortable, sourceDateEpoch);
await portable.createPortableArchive(path.join(second, 'doal-win32-x64'), secondPortable, sourceDateEpoch);
const portableHashes = {first: await digest(firstPortable), second: await digest(secondPortable)};
portableHashes.identical = portableHashes.first === portableHashes.second;
const roundTrip = path.join(output, 'portable-roundtrip');
await fs.mkdir(roundTrip, {recursive: true});
await extract(firstPortable, {dir: roundTrip});
const extracted = await snapshot(path.join(roundTrip, 'doal-win32-x64'));
const portableRoundTrip = [...new Set([...Object.keys(before), ...Object.keys(extracted)])].every(file => before[file] === extracted[file]);
const report = {
  sourceCommit: process.env.GITHUB_SHA || null,
  sourceDateEpoch: process.env.SOURCE_DATE_EPOCH || null,
  scope: 'Two clean compilations and package builds in one pinned hosted-runner environment. Signatures are not generated.',
  companions: jarResults,
  packagedPayloads: {files: Object.keys(before).length, first: before, second: after, changed: changedPayloads},
  installer: {first: firstInstaller, second: secondInstaller, identical: firstInstaller === secondInstaller},
  squirrelPackage: {first: firstPackage, second: secondPackage, identical: firstPackage === secondPackage},
  portableArchive: portableHashes,
  portableRoundTrip,
};
await fs.writeFile(path.join(output, 'REPRODUCIBILITY.json'), JSON.stringify(report, null, 2) + '\n');
if (changedPayloads.length || jarResults.some(file => file.first !== file.second) || !portableHashes.identical || !portableRoundTrip) throw Error('Unsigned application payloads or portable archives are not reproducible. See REPRODUCIBILITY.json.');
console.log('All Companion and packaged application file hashes match across two builds.');
console.log('Installer identical:', report.installer.identical, 'Squirrel package identical:', report.squirrelPackage.identical);
