const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const env = { ...process.env, DOAL_TEST_PROFILE: 'profile-' + randomUUID() };
delete env.ELECTRON_RUN_AS_NODE;
const live = process.argv.includes('--live-player');
const fabric = process.argv.includes('--fabric');
const audit = process.argv.includes('--docs') || process.argv.includes('--ui-audit') || process.argv.includes('--soak');
for (const flags of audit || fabric || live || process.argv.some(arg=>arg.startsWith('--native-')) ? [[]] : [[], ['--replay']]) {
  const result = spawnSync(
    require('electron'),
    ['tests/companion.cjs', ...process.argv.slice(2), ...flags],
    { env, stdio: 'inherit', windowsHide: true, timeout: audit ? 230000 : live ? 220000 : fabric ? 110000 : 60000 },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
