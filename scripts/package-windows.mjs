import path from 'node:path';
import { api } from '@electron-forge/core';

if (process.platform !== 'win32') throw Error('Windows is required.');
await api.package({dir: process.cwd(), outDir: path.resolve(process.env.DOAL_ARTIFACT_ROOT || 'out'), platform: 'win32', arch: 'x64', interactive: false});
