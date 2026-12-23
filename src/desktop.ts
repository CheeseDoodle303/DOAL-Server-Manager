import {
  app,
  autoUpdater,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  shell,
  dialog,
  safeStorage,
} from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { atomicJson, readJson, type Notice } from './scheduler';
import { githubFeed } from './githubUpdates';
declare const DOAL_UPDATE_PUBLIC_KEY: string;
declare const DOAL_UPDATE_FEED: string;
export type Preferences = {
  tray: boolean;
  startup: boolean;
  native: boolean;
  updates: boolean;
};
export type DesktopState = Preferences & {
  version: string;
  packaged: boolean;
  feed: boolean;
  update: string;
  ready: boolean;
  github: boolean;
  hasAccess: boolean;
  message?: string;
};
const defaults = { tray: false, startup: false, native: false, updates: false };
function preferences(p: Preferences) {
  if (
    !p ||
    [p.native, p.startup, p.tray, p.updates].some((v) => typeof v !== 'boolean')
  )
    throw Error('Invalid desktop settings.');
  return {
    tray: p.tray,
    startup: p.startup,
    native: p.native,
    updates: p.updates,
  };
}
export class Desktop {
  private file = path.join(app.getPath('userData'), 'desktop.json');
  private logs = path.join(app.getPath('userData'), 'diagnostics');
  private prefs = defaults;
  private icon?: Tray;
  private access = path.join(app.getPath('userData'), 'github-access.enc');
  private githubKey =
    typeof DOAL_UPDATE_PUBLIC_KEY === 'string' ? DOAL_UPDATE_PUBLIC_KEY : '';
  private hasAccess = false;
  private stage?: string;
  private checkAbort?: AbortController;
  private nativeUpdate = false;
  private feed = false;
  private update = '';
  private pending = false;
  private quitting = false;
  private updating = false;
  private saving = false;
  private lastAlert = 0;
  private writes = Promise.resolve();
  constructor(private active: () => boolean) {}
  get installingUpdate() {
    return this.nativeUpdate;
  }
  async init() {
    this.prefs = preferences(await readJson(this.file, defaults));
    app.on('before-quit', () => {
      this.quitting = true;
      this.checkAbort?.abort();
      if (!this.nativeUpdate) this.clearStage();
      this.icon?.destroy();
    });
    if (app.isPackaged && process.platform === 'win32') {
      const file = path.join(process.resourcesPath, 'release.json');
      try {
        const bundled =
          typeof DOAL_UPDATE_FEED === 'string' ? DOAL_UPDATE_FEED : '';
        if (this.githubKey) {
          if (
            process.arch !== 'x64' ||
            !(await fs
              .stat(path.resolve(process.execPath, '..', '..', 'Update.exe'))
              .then(
                (s) => s.isFile(),
                () => false,
              ))
          )
            throw Error('GitHub updates require an x64 Squirrel installation.');
          this.hasAccess = await fs.access(this.access).then(
            () => true,
            () => false,
          );
        } else {
          const feed = bundled || (await readJson(file, { feed: '' })).feed;
          if (!feed) return;
          const url = new URL(feed);
          if (
            url.protocol !== 'https:' ||
            url.username ||
            url.password ||
            url.search ||
            url.hash
          )
            throw Error('Invalid update feed');
          autoUpdater.setFeedURL({ url: url.href });
        }
        this.feed = true;
        autoUpdater.on('error', () => {
          this.update = 'Check failed. Verify the network and update feed.';
          this.complete();
        });
        autoUpdater.on('update-not-available', () => {
          this.update = 'Up to date';
          this.complete();
        });
        autoUpdater.on('update-available', () => {
          this.update = 'Downloading update';
        });
        autoUpdater.on('update-downloaded', () => {
          if (!this.nativeUpdate) return;
          const restart = this.githubKey && !this.quitting;
          this.complete();
          this.pending = true;
          this.update = 'Ready to restart';
          if (restart) this.restart();
        });
        if (this.prefs.updates) {
          if (process.argv.includes('--squirrel-firstrun'))
            setTimeout(() => void this.check(), 15000).unref();
          else void this.check();
        }
      } catch {
        this.feed = false;
        this.update =
          'Update service unavailable. Check the installation and update configuration.';
      }
    }
  }
  attach(win: BrowserWindow) {
    this.syncTray(win);
    win.on('close', (event) => {
      if (this.icon && !this.quitting) {
        event.preventDefault();
        win.hide();
      }
    });
  }
  private syncTray(win: BrowserWindow) {
    if (this.prefs.tray && !this.icon) {
      const root = app.isPackaged
        ? process.resourcesPath
        : path.join(app.getAppPath(), 'assets');
      const icon = new Tray(path.join(root, 'doal.ico'));
      const show = () => {
        win.show();
        win.focus();
      };
      icon.setToolTip('DOAL Server Management');
      icon.setContextMenu(
        Menu.buildFromTemplate([
          { label: 'Open DOAL', click: show },
          { label: 'Quit DOAL', click: () => app.quit() },
        ]),
      );
      icon.on('click', show);
      this.icon = icon;
    } else if (!this.prefs.tray && this.icon) {
      this.icon.destroy();
      this.icon = undefined;
    }
  }
  private clearStage() {
    if (this.stage) {
      const dir = this.stage;
      this.stage = undefined;
      void fs
        .rm(dir, { recursive: true, force: true, maxRetries: 3 })
        .catch(() => {});
    }
  }
  private complete() {
    this.updating = false;
    this.nativeUpdate = false;
    this.clearStage();
  }
  private startSquirrel() {
    this.nativeUpdate = true;
    this.updating = true;
    this.update = this.stage
      ? 'Installing verified update'
      : 'Checking for updates';
    try {
      if (this.stage) autoUpdater.setFeedURL({ url: this.stage });
      autoUpdater.checkForUpdates();
    } catch (error) {
      this.complete();
      throw error;
    }
  }
  private restart() {
    this.quitting = true;
    try {
      autoUpdater.quitAndInstall();
    } catch {
      this.quitting = false;
      this.update = 'Restart failed. Close and reopen DOAL to use the update.';
    }
  }
  private async check() {
    if (!this.feed || this.updating || this.pending || this.quitting) return;
    if (!this.githubKey && this.active()) {
      this.update =
        'Stop all servers and wait for operations to finish before checking this feed.';
      return;
    }
    this.updating = true;
    this.update = 'Checking for updates';
    try {
      if (this.githubKey) {
        const controller = new AbortController();
        this.checkAbort = controller;
        const token = this.hasAccess
          ? (
              await safeStorage.decryptStringAsync(
                await fs.readFile(this.access),
              )
            ).result
          : '';
        this.stage = await githubFeed(
          app.getVersion(),
          this.githubKey,
          token,
          app.getPath('temp'),
          controller.signal,
        );
        if (!this.stage || this.quitting) {
          this.update = 'Up to date';
          this.complete();
          return;
        }
        // On Windows Electron's checkForUpdates invokes Squirrel's --update.
        // Wait for explicit confirmation before giving Squirrel the verified package.
        this.pending = true;
        this.updating = false;
        this.update = 'Verified update ready to install';
      } else {
        this.startSquirrel();
      }
    } catch {
      this.complete();
      this.update =
        'Update unavailable. Check installation, access and release integrity.';
    } finally {
      this.checkAbort = undefined;
    }
  }
  record(n: Notice) {
    if (
      this.prefs.native &&
      Date.now() - this.lastAlert > 3000 &&
      Notification.isSupported()
    ) {
      this.lastAlert = Date.now();
      try {
        new Notification({
          title: 'DOAL Server Management',
          body: n.message.slice(0, 180),
        }).show();
      } catch {}
    }
    this.writes = this.writes
      .then(async () => {
        await fs.mkdir(this.logs, { recursive: true });
        const file = path.join(this.logs, 'events.jsonl');
        if (
          await fs.stat(file).then(
            (s) => s.size > 1024 * 1024,
            () => false,
          )
        )
          await fs.rename(file, file + '.previous');
        await fs.appendFile(
          file,
          JSON.stringify({
            time: new Date().toISOString(),
            category: n.category,
            server: n.serverId,
          }) + '\n',
          { mode: 0o600 },
        );
      })
      .catch(() => {});
  }
  async action(
    win: BrowserWindow,
    action: string,
    input?: Preferences | string,
  ): Promise<DesktopState> {
    let message: string | undefined;
    if (action === 'report') {
      const { filePath, canceled } = await dialog.showSaveDialog(win, {
        title: 'Export support report',
        defaultPath: 'DOAL-support-' + Date.now() + '.json',
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (!canceled && filePath) {
        const metrics = app.getAppMetrics();
        const report = {
          created: new Date().toISOString(),
          version: app.getVersion(),
          packaged: app.isPackaged,
          platform: process.platform,
          architecture: process.arch,
          electron: process.versions.electron,
          processCount: metrics.length,
          workingSetKiB: metrics.reduce(
            (sum, p) => sum + p.memory.workingSetSize,
            0,
          ),
          busy: this.active(),
          updateConfigured: this.feed,
          updatePending: this.pending,
        };
        try {
          await fs.writeFile(filePath, JSON.stringify(report, null, 2) + '\n', {
            flag: 'wx',
            mode: 0o600,
          });
        } catch {
          throw Error(
            'Cannot export. Choose an unused filename in a writable folder.',
          );
        }
        message = 'Support report saved.';
      }
    } else if (
      action === 'access' &&
      typeof input === 'string' &&
      this.githubKey &&
      this.feed
    ) {
      if (this.updating || this.saving)
        throw Error('Wait for the current operation to finish.');
      this.saving = true;
      try {
        if (!input) {
          await fs.rm(this.access, { force: true });
        } else {
          if (!/^github_pat_[a-zA-Z0-9_]{25,240}$/.test(input))
            throw Error('Enter a fine-grained GitHub token.');
          const encrypted = await safeStorage.encryptStringAsync(input);
          await fs.writeFile(this.access, encrypted, {
            mode: 0o600,
            flag: 'wx',
          });
        }
        this.hasAccess = !!input;
        message = input ? 'Update access saved.' : 'Update access removed.';
      } finally {
        this.saving = false;
      }
    } else if (action === 'save' && input && typeof input === 'object') {
      if (this.saving) throw Error('Saving preferences.');
      this.saving = true;
      const old = this.prefs;
      try {
        this.prefs = preferences(input);
        this.syncTray(win);
        if (
          app.isPackaged &&
          process.platform === 'win32' &&
          old.startup !== this.prefs.startup
        )
          app.setLoginItemSettings({ openAtLogin: this.prefs.startup });
        await atomicJson(this.file, this.prefs);
      } catch (e) {
        const changed = old.startup !== this.prefs.startup;
        this.prefs = old;
        this.syncTray(win);
        if (changed && app.isPackaged && process.platform === 'win32')
          app.setLoginItemSettings({ openAtLogin: old.startup });
        throw e;
      } finally {
        this.saving = false;
      }
    } else if (action === 'logs' || action === 'folder') {
      const dir = action === 'logs' ? this.logs : app.getPath('userData');
      await fs.mkdir(dir, { recursive: true });
      const error = await shell.openPath(dir);
      if (error) throw Error(error);
    } else if (action === 'check') void this.check();
    else if (action === 'apply' && this.pending) {
      if (this.active())
        throw Error(
          'Stop all servers and wait for operations to finish first.',
        );
      if (this.updating || this.quitting)
        throw Error('An update is already in progress.');
      if (this.stage) {
        this.pending = false;
        try {
          this.startSquirrel();
        } catch {
          this.update =
            'Could not start the Windows installer. Check for the update again.';
        }
      } else this.restart();
    } else if (action !== 'get') throw Error('Invalid desktop action.');
    return {
      ...this.prefs,
      version: app.getVersion(),
      packaged: app.isPackaged && process.platform === 'win32',
      feed: this.feed,
      update: this.update,
      ready: this.pending,
      github: this.feed && !!this.githubKey,
      hasAccess: this.hasAccess,
      message,
    };
  }
}
