import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';

export function paperVersions(data: Record<string, unknown>) {
  const groups = Object.entries(data);
  return [
    ...new Set(
      groups
        .flatMap(([key, values]) => (Array.isArray(values) ? values : [key]))
        .filter(
          (id): id is string =>
            typeof id === 'string' && /^[\w.-]{1,40}$/.test(id),
        ),
    ),
  ].sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
}

export async function installDownload(
  root: string,
  download: { fileName: string; sha1?: string; sha256?: string },
  response: Response,
) {
  const { fileName, sha1, sha256 } = download;
  if (!/^[\w.+-]+\.jar$/i.test(fileName))
    throw Error('Invalid provider filename.');
  if (!response.ok || !response.body)
    throw Error('Download failed with HTTP ' + response.status);
  const destination = path.join(root, fileName);
  const temp = destination + '.doal-download-' + randomUUID();
  const hash = createHash(sha256 ? 'sha256' : 'sha1');
  let size = 0;
  const signature = Buffer.alloc(4);
  const meter = new Transform({
    transform(chunk: Buffer, _, done) {
      if (size < 4) chunk.copy(signature, size, 0, 4 - size);
      size += chunk.length;
      if (size > 512 * 1024 * 1024)
        return done(Error('Download exceeds 512 MB.'));
      hash.update(chunk);
      done(null, chunk);
    },
  });
  try {
    await pipeline(
      response.body as unknown as AsyncIterable<Uint8Array>,
      meter,
      createWriteStream(temp, { flags: 'wx' }),
    );
    if (size < 10000 || signature.readUInt32LE(0) !== 0x04034b50)
      throw Error('Invalid or incomplete JAR download.');
    const expected = sha256 ?? sha1;
    if (expected && hash.digest('hex') !== expected.toLowerCase())
      throw Error('Download checksum mismatch.');
    const file = await fs.open(temp, 'r');
    try {
      const tail = Buffer.alloc(Math.min(size, 65557));
      await file.read(tail, 0, tail.length, size - tail.length);
      const end = tail.lastIndexOf(Buffer.from([80, 75, 5, 6]));
      if (
        end < 0 ||
        end + 22 > tail.length ||
        end + 22 + tail.readUInt16LE(end + 20) !== tail.length ||
        !tail.readUInt16LE(end + 10)
      )
        throw Error('Missing JAR directory. Download may be truncated.');
    } finally {
      await file.close();
    }
    // Publish only complete files. A hard link cannot overwrite a concurrent install.
    await fs.link(temp, destination);
    return size;
  } finally {
    await fs.rm(temp, { force: true }).catch(() => {});
  }
}
