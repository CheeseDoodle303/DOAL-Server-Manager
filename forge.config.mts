import { loadingGif, setupIcon, verifyInstallerAssets } from './scripts/windows-installer-assets.mjs';
import { existsSync } from 'node:fs';
import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel, type MakerSquirrelConfig } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { MakerDeb } from '@electron-forge/maker-deb';
import { MakerRpm } from '@electron-forge/maker-rpm';
import { VitePlugin } from '@electron-forge/plugin-vite';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { FuseV1Options, FuseVersion } from '@electron/fuses';

const thumbprint = process.env.DOAL_SIGN_THUMBPRINT?.trim();
if (thumbprint && !/^[a-f0-9]{40}$/i.test(thumbprint)) throw Error('Invalid Windows certificate thumbprint.');
// Packager and Squirrel depend on different versions of windows-sign with distinct hash enum types.
type AppSigner = Exclude<NonNullable<ForgeConfig['packagerConfig']>['windowsSign'],true|undefined>;
type InstallerSigner = NonNullable<MakerSquirrelConfig['windowsSign']>;
const windowsSign = thumbprint ? {
  automaticallySelectCertificate: false,
  signWithParams: ['/sha1', thumbprint],
  timestampServer: 'http://timestamp.digicert.com',
} : undefined;

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    win32metadata: {
      ProductName: 'DOAL Server Management',
      FileDescription: 'DOAL Server Management',
    },
    windowsSign: windowsSign && {...windowsSign, hashes: ['sha256'] as AppSigner['hashes']},
    ...(process.platform === 'win32' ? { icon: 'assets/doal.ico' } : {}),
    electronZipDir: process.env.DOAL_ELECTRON_ZIP_DIR,
    extraResource: [
      'assets/doal.ico',
      'assets/THIRD-PARTY-LICENSES.txt',
      'LICENSE',
      'companion-plugin/build/libs/doal-companion-1.1.0.jar',
      'companion-fabric/doal-companion-fabric-live.jar',
      ...['companion-native/forge/build/libs/doal-companion-forge-1.20.1-1.0.0.jar',
        'companion-native/neoforge/build/libs/doal-companion-neoforge-1.21.1-1.0.0.jar'].filter(file => existsSync(file)),
    ],
  },
  rebuildConfig: {},
  hooks: {
    preMake: async () => {
      if (process.platform === 'win32') verifyInstallerAssets();
    },
    postMake: async (_config, results) => {
      for (const result of results) {
        if (result.platform !== 'win32') continue;
        for (const artifact of result.artifacts.filter(file => /setup\.exe$/i.test(file))) {
          verifyInstallerAssets(artifact);
        }
      }
      return results;
    },
  },
  makers: [
    new MakerSquirrel({
      windowsSign: windowsSign && {...windowsSign, hashes: ['sha256'] as InstallerSigner['hashes']},
      loadingGif,
      setupIcon,
      title: 'DOAL Server Management',
      description: 'DOAL Server Management',
    }),
    new MakerZIP({}, ['darwin']),
    new MakerRpm({}),
    new MakerDeb({}),
  ],
  plugins: [
    new VitePlugin({
      // `build` can specify multiple entry builds, which can be Main process, Preload scripts, Worker process, etc.
      // If you are familiar with Vite configuration, it will look really familiar.
      build: [
        {
          // `entry` is just an alias for `build.lib.entry` in the corresponding file of `config`.
          entry: 'src/main.ts',
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          entry: 'src/preload.ts',
          config: 'vite.preload.config.mts',
          target: 'preload',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.mts',
        },
      ],
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;
