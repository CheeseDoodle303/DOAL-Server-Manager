import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';

const root = process.cwd();
const jdk = process.env.JAVA_HOME;
if (!jdk) throw Error('JDK 25 is required for the Fabric build.');
const directory = path.resolve('.cache/ci-fabric');
await fs.mkdir(directory, {recursive: true});
const installer = path.join(directory, 'fabric-installer.jar');
const response = await fetch('https://maven.fabricmc.net/net/fabricmc/fabric-installer/2.0.1/fabric-installer-2.0.1.jar');
if (!response.ok) throw Error('Fabric installer download failed.');
const bytes = Buffer.from(await response.arrayBuffer());
if (createHash('sha256').update(bytes).digest('hex') !== '156f5daf48d3a50157c79259cb5221ccb775a19ce7ccfb2ebc4c4284e2715f71') throw Error('Fabric installer checksum mismatch.');
await fs.writeFile(installer, bytes);
const java = path.join(jdk, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
function run(file, args, cwd = root) {
  const result = spawnSync(file, args, {cwd, stdio: 'inherit', windowsHide: true});
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(file + ' failed with ' + result.status);
}
// Download compile inputs only. Never accept the Minecraft EULA or run a server.
run(java, ['-jar', installer, 'server', '-mcversion', '26.4.1', '-loader', '0.20.1', '-downloadMinecraft', '-dir', directory]);
// The bundler extracts its libraries before the EULA check. Do not run it here.
// Extract the embedded server and libraries directly instead.
const jar = path.join(jdk, 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar');
run(jar, ['xf', path.join(directory, 'server.jar')], directory);
await fs.mkdir(path.join(directory, 'versions'), {recursive: true});
await fs.cp(path.join(directory, 'META-INF/versions'), path.join(directory, 'versions'), {recursive: true});
await fs.cp(path.join(directory, 'META-INF/libraries'), path.join(directory, 'libraries'), {recursive: true});
const lock = JSON.parse(await fs.readFile('companion-fabric/build-inputs.lock.json', 'utf8'));
const actualLibraries = (await fs.readdir(path.join(directory, 'libraries'), {recursive: true, withFileTypes: true}))
  .filter(file => file.isFile() && file.name.endsWith('.jar'))
  .map(file => path.relative(directory, path.join(file.parentPath, file.name)).split(path.sep).join('/')).sort();
const expectedLibraries = lock.files.map(file => file.path).filter(file => file.startsWith('libraries/')).sort();
if (JSON.stringify(actualLibraries) !== JSON.stringify(expectedLibraries)) throw Error('Fabric library inventory differs from the reviewed build inputs.');
for (const file of lock.files) {
  const bytes = await fs.readFile(path.join(directory, file.path));
  if (createHash('sha256').update(bytes).digest('hex') !== file.sha256) throw Error('Compile input checksum mismatch for ' + file.path);
}
run(process.execPath, ['companion-fabric/build.cjs', directory, jdk]);
