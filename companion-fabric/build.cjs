const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');

const [serverDirectory, jdkDirectory] = process.argv.slice(2);
if (!serverDirectory) throw Error('Pass the path to an initialized Fabric 26.4.1 server.');
const root = path.dirname(__dirname);
const server = path.resolve(serverDirectory);
const libraries = path.join(server, 'libraries');
const minecraft = path.join(server, 'versions', '26.4.1', 'server-26.4.1.jar');
const loader = path.join(libraries, 'net', 'fabricmc', 'fabric-loader', '0.20.1', 'fabric-loader-0.20.1.jar');
if (!fs.existsSync(minecraft) || !fs.existsSync(loader)) throw Error('Minecraft 26.4.1 or Fabric Loader 0.20.1 is missing.');

const settings = jdkDirectory ? '' : spawnSync('java', ['-XshowSettings:properties', '-version'], { encoding: 'utf8' }).stderr;
const home = jdkDirectory ?? settings?.match(/^\s*java\.home\s*=\s*(.+)$/m)?.[1]?.trim();
if (!home) throw Error('Provide the path to a JDK with a Java 25 or newer compiler.');
const exe = process.platform === 'win32' ? '.exe' : '';
const jdk = (tool, args) => execFileSync(path.join(home, 'bin', tool + exe), args, { stdio: 'inherit' });

const classpath = [minecraft, ...fs.readdirSync(libraries, { recursive: true, withFileTypes: true })
  .filter(file => file.isFile() && file.name.endsWith('.jar')).map(file => path.join(file.parentPath, file.name)).sort()];
const output = path.join(root, '.vite');
fs.mkdirSync(output, { recursive: true });
const build = fs.mkdtempSync(path.join(output, 'fabric-build-'));
const metadata = path.join(__dirname, 'live-classes');
const destination = path.join(__dirname, 'doal-companion-fabric-live.jar');
const staged = path.join(build, path.basename(destination));

jdk('javac', ['--release', '25', '-proc:none', '-encoding', 'UTF-8', '-cp', classpath.join(path.delimiter),
  '-d', build, path.join(__dirname, 'DOALFabric.java'), path.join(__dirname, 'FabricInventory.java'), path.join(__dirname, 'PlayerListMixin.java')]);
const epoch = process.env.SOURCE_DATE_EPOCH;
if (epoch && !/^\d+$/.test(epoch)) throw Error('Invalid SOURCE_DATE_EPOCH.');
// ZIP timestamps start in 1980. A fixed default also supports local rebuilds.
const archiveDate = new Date(Math.max(Number(epoch || '315532802'), 315532802) * 1000).toISOString();
jdk('jar', ['--create', '--date=' + archiveDate, '--file', staged, '-C', build, 'com',
  '-C', metadata, 'fabric.mod.json', '-C', metadata, 'doal.mixins.json']);
fs.renameSync(staged, destination);
console.log(destination);
