const fs = require('node:fs');
const path = require('node:path');

const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
const inventory = [];
for (const [location, entry] of Object.entries(lock.packages)) {
  if (!location) continue;
  const license = entry.license;
  if (!license) throw Error('Missing license declaration for ' + location);
  const files = fs.existsSync(location) ? fs.readdirSync(location).filter(name => /^(license|licence|copying|notice)(\.|$)/i.test(name)) : [];
  inventory.push({
    name: entry.name || location.split('node_modules/').at(-1),
    version: entry.version,
    license,
    development: !!entry.dev,
    integrity: entry.integrity || null,
    licenseFiles: files.map(file => path.posix.join(location, file)),
  });
}
fs.writeFileSync('docs/distribution/npm-license-inventory.json', JSON.stringify(inventory, null, 2) + '\n');
console.log('Recorded license declarations for', inventory.length, 'locked packages. Review notices and shipped artifacts separately.');
