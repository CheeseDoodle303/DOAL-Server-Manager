import { createHash, createPublicKey, verify } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

export const updateRepo = 'CheeseDoodle303/DOAL-Server-Manager';
export const updateManifestName = 'doal-update.json';
export const maxPackageBytes = 512 * 1024 * 1024;
const api = 'https://api.github.com/repos/' + updateRepo + '/releases/';
const invalid = () => Error('Invalid GitHub release.');
type Asset = { name: string; id: number; state: string; size: number };

function parseVersion(text: string, installed = false) {
  if (typeof text !== 'string' || text.length > 128) throw invalid();
  const match =
    /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(
      text,
    );
  if (!match || (!installed && (match[4] || match[5]))) throw invalid();
  return { numbers: match.slice(1, 4).map(Number), prerelease: !!match[4] };
}

export function updatePackageName(version: string) {
  parseVersion(version);
  return 'doal-' + version + '-full.nupkg';
}

export function updatePayload(version: string, sha256: string, size: number) {
  return Buffer.from(
    JSON.stringify([updateRepo, 'win32-x64', version, sha256, size]),
  );
}

async function request(
  part: string,
  token: string,
  binary = false,
  cancel?: AbortSignal,
) {
  const headers: Record<string, string> = {
    Accept: binary ? 'application/octet-stream' : 'application/vnd.github+json',
    'User-Agent': 'DOAL-Updater',
  };
  if (token) headers.Authorization = 'Bearer ' + token;
  const timeout = AbortSignal.timeout(binary ? 600_000 : 30_000);
  const signal = cancel ? AbortSignal.any([timeout, cancel]) : timeout;
  let res = await fetch(api + part, { headers, redirect: 'manual', signal });
  if (binary && res.status === 302) {
    const url = new URL(res.headers.get('location') || '');
    await res.body?.cancel();
    if (
      url.origin !== 'https://release-assets.githubusercontent.com' ||
      url.username ||
      url.password
    )
      throw invalid();
    // Never send a private repository credential to a download host.
    res = await fetch(url, { redirect: 'error', signal });
  }
  if (res.status !== 200 || !res.body) {
    await res.body?.cancel();
    throw invalid();
  }
  return res.body;
}

async function* chunks(body: ReadableStream<Uint8Array>, cap: number) {
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      cap -= value.byteLength;
      if (cap < 0) throw invalid();
      yield value;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

async function json(body: ReadableStream<Uint8Array>, cap: number) {
  const parts: Uint8Array[] = [];
  for await (const part of chunks(body, cap)) parts.push(part);
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

// A Squirrel feed is constructed only from an authenticated, complete package.
// Treat GitHub release metadata, including the digest, as untrusted input.
export async function githubFeed(
  current: string,
  publicKey: string,
  token: string,
  temp: string,
  signal?: AbortSignal,
) {
  const installed = parseVersion(current, true);
  const key = createPublicKey({
    key: Buffer.from(publicKey, 'base64'),
    format: 'der',
    type: 'spki',
  });
  if (key.asymmetricKeyType !== 'ed25519') throw invalid();
  const release = await json(
    await request('latest', token, false, signal),
    512 * 1024,
  );
  if (
    release.draft !== false ||
    release.prerelease !== false ||
    !Array.isArray(release.assets) ||
    typeof release.tag_name !== 'string' ||
    !release.tag_name.startsWith('v')
  )
    throw invalid();
  const version = release.tag_name.slice(1);
  const difference = parseVersion(version)
    .numbers.map((n, i) => n - installed.numbers[i])
    .find((n) => n !== 0);
  if ((difference ?? (installed.prerelease ? 1 : 0)) <= 0) return;
  function asset(name: string) {
    const found: Asset[] = release.assets.filter(
      (a: Asset) => a?.name === name,
    );
    const a = found[0];
    if (
      found.length !== 1 ||
      !Number.isSafeInteger(a.id) ||
      a.id <= 0 ||
      a.state !== 'uploaded'
    )
      throw invalid();
    return a;
  }
  const name = updatePackageName(version);
  const pkg = asset(name);
  const manifest = asset(updateManifestName);
  if (manifest.id === pkg.id) throw invalid();
  const { sha256, size, signature } = await json(
    await request('assets/' + manifest.id, token, true, signal),
    4096,
  );
  if (
    typeof sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(sha256) ||
    !Number.isSafeInteger(size) ||
    size !== pkg.size ||
    size < 1 ||
    size > maxPackageBytes ||
    typeof signature !== 'string' ||
    !/^[A-Za-z0-9+/]{86}==$/.test(signature)
  )
    throw invalid();
  if (
    !verify(
      null,
      updatePayload(version, sha256, size),
      key,
      Buffer.from(signature, 'base64'),
    )
  )
    throw invalid();
  signal?.throwIfAborted();
  const folder = await mkdtemp(join(temp, 'doal-feed-'));
  try {
    const hash = createHash('sha256');
    const squirrel = createHash('sha1'); // RELEASES file format only
    let received = 0;
    const stream = await request('assets/' + pkg.id, token, true, signal);
    await pipeline(
      async function* () {
        for await (const part of chunks(stream, size)) {
          hash.update(part);
          squirrel.update(part);
          received += part.byteLength;
          yield part;
        }
      },
      createWriteStream(join(folder, name), { flags: 'wx', mode: 0o600 }),
    );
    if (received !== size || hash.digest('hex') !== sha256) throw invalid();
    await writeFile(
      join(folder, 'RELEASES'),
      squirrel.digest('hex') + ' ' + name + ' ' + size + '\n',
      { flag: 'wx' },
    );
    return folder;
  } catch (e) {
    await rm(folder, { recursive: true, force: true }).catch(() => {});
    throw e;
  }
}
