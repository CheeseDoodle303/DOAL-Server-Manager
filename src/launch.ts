import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';

export async function javaExecutable(configured: string) {
  if (configured) return configured;

  const candidates = new Set<string>();
  const name = process.platform === 'win32' ? 'java.exe' : 'java';

  if (process.env.JAVA_HOME)
    candidates.add(path.join(process.env.JAVA_HOME, 'bin', name));

  for (const entry of (process.env.PATH ?? '').split(path.delimiter)) {
    const directory = entry.replace(/^"|"$/g, '');
    if (path.isAbsolute(directory))
      candidates.add(path.join(directory, name));
  }

  if (process.platform === 'win32') {
    const base = process.env.ProgramFiles ?? 'C:\\Program Files';
    for (const vendor of ['Java', 'Eclipse Adoptium', 'Microsoft', 'Amazon Corretto', 'BellSoft']) {
      const root = path.join(base, vendor);
      const folders = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
      for (const folder of folders) {
        if (folder.isDirectory())
          candidates.add(path.join(root, folder.name, 'bin', name));
      }
    }
  }

  const available = await Promise.all(
    [...candidates].map(async (executable) => {
      const exists = await fs.stat(executable).then(s => s.isFile(), () => false);
      if (!exists) return null;
      const result = await probeJava(executable);
      return result.installed && result.majorVersion
        ? { executable, major: result.majorVersion }
        : null;
    })
  );

  const best = available
    .filter((entry): entry is { executable: string; major: number } => entry !== null)
    .sort((a, b) => b.major - a.major)[0];

  if (!best) throw Error('No working Java installation found.');
  return best.executable;
}
export type LaunchOptions = {
  retryLimit?: number;
  retryDelay?: number;
  requirements?: Record<string, { major: number; size: number; mtime: number }>;
  minMemoryGb: number;
  maxMemoryGb: number;
  jvmArgs: string;
  javaPath: string;
};
const defaults: LaunchOptions = {
  minMemoryGb: 1,
  maxMemoryGb: 2,
  jvmArgs: '',
  javaPath: '',
};
export function validateLaunch(input: LaunchOptions) {
  const { retryLimit = 0, retryDelay = 30 } = input;
  if (
    !Number.isInteger(retryLimit) ||
    retryLimit < 0 ||
    retryLimit > 5 ||
    !Number.isInteger(retryDelay) ||
    retryDelay < 5 ||
    retryDelay > 600
  )
    throw Error('Choose 0 to 5 retries and a delay from 5 to 600 seconds.');
  const { minMemoryGb: min, maxMemoryGb: max, jvmArgs, javaPath } = input;
  if (
    !Number.isInteger(min) ||
    !Number.isInteger(max) ||
    min < 1 ||
    max > 64 ||
    min > max
  )
    throw Error(
      'Choose whole memory values from 1 to 64 GB with minimum at or below maximum.',
    );
  if (
    typeof javaPath !== 'string' ||
    (javaPath &&
      (!path.isAbsolute(javaPath) ||
        !/^java(?:\.exe)?$/i.test(path.basename(javaPath))))
  )
    throw Error('Choose a Java executable using Browse.');
  if (
    typeof jvmArgs !== 'string' ||
    jvmArgs.length > 512 ||
    /[\r\n]/.test(jvmArgs)
  )
    throw Error('Enter a single line of JVM options.');
  const flags = jvmArgs.trim().split(/\s+/).filter(Boolean);
  const keys = new Set<string>();
  for (const flag of flags) {
    if (
      !/^-XX:(?:[+-](?:UseG1GC|UseParallelGC|UseSerialGC|AlwaysPreTouch|DisableExplicitGC|UseStringDeduplication)|(?:MaxGCPauseMillis|ParallelGCThreads|ConcGCThreads|ActiveProcessorCount)=[1-9]\d{0,4})$/.test(
        flag,
      )
    )
      throw Error(
        'Unsupported JVM option. Use the tuning options listed under Launch settings.',
      );
    const key = flag
      .replace(/^.*?:[+-]?/, '')
      .split('=')[0]
      .replace(/^Use(?:G1|Parallel|Serial)GC$/, 'Collector');
    if (keys.has(key)) throw Error('Duplicate or conflicting JVM options.');
    keys.add(key);
  }
  return ['-Xms' + min + 'G', '-Xmx' + max + 'G', ...flags];
}

export function launchStore(root: string, id: string) {
  const directory = path.join(root, 'launch');
  const file = path.join(
    directory,
    createHash('sha256').update(id).digest('hex') + '.json',
  );
  return {
    async read(): Promise<LaunchOptions> {
      try {
        const value = JSON.parse(await fs.readFile(file, 'utf8'));
        validateLaunch(value);
        return value;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT')
          return { ...defaults };
        throw Error(
          'Launch settings could not be read. Original preserved at ' + file,
          { cause: error },
        );
      }
    },
    async save(value: LaunchOptions) {
      validateLaunch(value);
      await fs.mkdir(directory, { recursive: true });
      const temp = file + '.' + randomUUID() + '.tmp';
      try {
        await fs.writeFile(temp, JSON.stringify(value, null, 2), {
          flag: 'wx',
        });
        await fs.rename(temp, file);
      } finally {
        await fs.rm(temp, { force: true }).catch(() => {});
      }
    },
  };
}
const probes = new Map<string, {
  fingerprint: string;
  until: number;
  result: ReturnType<typeof runJavaProbe>;
}>();

export async function probeJava(configured: string, flags: string[] = []) {
  let executable: string;
  try {
    executable = await javaExecutable(configured);
  } catch (error) {
    return {
      installed: false,
      majorVersion: null,
      version: null,
      error: String(error),
      output: '',
    };
  }
  // Only reuse successful version checks. Custom JVM flags always get a fresh process.
  if (flags.length) return runJavaProbe(executable, flags);
  const info = await fs.stat(executable).catch(() => undefined);
  if (!info?.isFile()) return runJavaProbe(executable, flags);
  const fingerprint = [info.ino, info.size, info.mtimeMs, info.ctimeMs].join('/');
  const old = probes.get(executable);
  if (old && old.fingerprint === fingerprint && old.until > Date.now()) return old.result;
  const result = runJavaProbe(executable, flags);
  if (probes.size >= 32) probes.delete(probes.keys().next().value!);
  probes.set(executable, { fingerprint, until: Date.now()+30000, result });
  const invalidate = () => {
    if (probes.get(executable)?.result === result) probes.delete(executable);
  };
  result.then(value => { if (!value.installed) invalidate(); }, invalidate);
  return result;
}

function runJavaProbe(executable: string, flags: string[]) {
  return new Promise<{
    installed: boolean;
    version: string | null;
    majorVersion: number | null;
    output: string;
    error: string | null;
  }>((resolve) => {
    execFile(
      executable,
      [...flags, '-version'],
      { windowsHide: true, timeout: 10000, maxBuffer: 65536 },
      (error, stdout, stderr) => {
        const output = (stderr + '\n' + stdout)
          .split(/\r?\n/)
          .filter((line) => !/picked up/i.test(line))
          .join('\n')
          .trim();
        const version =
          output.match(/(?:java|openjdk) version "([^"]+)"/i)?.[1] ?? null;
        const majorVersion =
          Number(version?.match(/^(?:1\.)?(\d+)/)?.[1]) || null;
        resolve({
          installed: !error && !!majorVersion,
          version,
          majorVersion,
          output: output.slice(0, 4000),
          error:
            error || !majorVersion
              ? 'Java failed to start. Check the executable and JVM options.'
              : null,
        });
      },
    );
  });
}
