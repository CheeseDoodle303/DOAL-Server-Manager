import path from 'node:path';
import { api } from '@electron-forge/core';

if (process.platform !== 'win32') throw Error('Build the Windows installer from Windows.');
const output = path.resolve(process.argv[2] || process.env.DOAL_ARTIFACT_ROOT || 'out');
const results = await api.make({
  dir: process.cwd(),
  outDir: output,
  platform: 'win32',
  arch: 'x64',
  interactive: false,
  fromPackage: process.argv.includes('--from-package'),
});
for (const result of results) {
  for (const artifact of result.artifacts) console.log(artifact);
}
