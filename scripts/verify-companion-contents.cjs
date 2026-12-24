const {execFileSync} = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const jar = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar') : 'jar';
const files = [
  'companion-plugin/build/libs/doal-companion-1.1.0.jar',
  'companion-fabric/doal-companion-fabric-live.jar',
  'companion-native/forge/build/libs/doal-companion-forge-1.20.1-1.0.0.jar',
  'companion-native/neoforge/build/libs/doal-companion-neoforge-1.21.1-1.0.0.jar',
];
const report = files.map(file => {
  const entries = execFileSync(jar, ['tf', file], {encoding: 'utf8'}).trim().split(/\r?\n/);
  const classes = entries.filter(name => name.endsWith('.class'));
  if (!classes.length) throw Error('Empty Companion archive ' + file);
  const unexpected = classes.filter(name => !name.startsWith('com/doal/') &&
    !(file.startsWith('companion-plugin/') && /^(com\/google\/gson\/|com\/google\/errorprone\/annotations\/|META-INF\/versions\/\d+\/module-info.class$)/.test(name)));
  const binaries = entries.filter(name => /\.(jar|zip|exe|dll|so|dylib|tiny|tsrg|srg)$/i.test(name));
  if (unexpected.length || binaries.length) throw Error('Unreviewed classes, binaries or mappings in ' + file + ': ' + [...unexpected, ...binaries].join(', '));
  return {file, classes: classes.length, bundledThirdParty: file.startsWith('companion-plugin/') ? ['Gson 2.11.0', 'Error Prone annotations 2.27.0'] : []};
});
fs.mkdirSync('out', {recursive: true});
fs.writeFileSync('out/COMPANION-CONTENTS.json', JSON.stringify(report, null, 2) + '\n');
console.log('Verified four Companion archives contain reviewed classes and no embedded server binaries or mappings.');
