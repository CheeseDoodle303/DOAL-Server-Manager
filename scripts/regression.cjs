const {spawnSync} = require('node:child_process');
const baseline = require('../tests/release12-inventory.json');
const result = spawnSync(process.execPath, [
  '--test', '--test-reporter=tap', 'tests/*.test.mjs', 'tests/*.test.cjs', 'account-security/*.test.cjs'
], {cwd:require('node:path').resolve(__dirname,'..'),encoding:'utf8',maxBuffer:16*1024*1024});
if(result.error) throw result.error;
const output = result.stdout;
const passed = output.split(/\r?\n/).filter(line=>/^ok \d+ - /.test(line) && !/ # (?:SKIP|TODO)/i.test(line))
  .map(line=>line.replace(/^ok \d+ - /,''));
const missing = baseline.filter(name=>!passed.includes(name));
const extra = passed.filter(name=>!baseline.includes(name));
if (result.status !== 0 || missing.length || process.argv.includes('--verbose')) process.stdout.write(output);
if (result.stderr) process.stderr.write(result.stderr);
console.log('Release 12 baseline passed',baseline.length-missing.length,'of',baseline.length);
if(missing.length) console.error('Missing or failed',missing);
console.log('Additional passing cases',extra);
console.log('Total passed',passed.length);
if(result.status !== 0 || missing.length) process.exitCode = 1;
