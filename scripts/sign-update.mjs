// Sign on a trusted release machine. Supply the private key on stdin only.
import fs from 'node:fs';
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
} from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  maxPackageBytes,
  updateManifestName,
  updatePackageName,
  updatePayload,
} from '../src/githubUpdates.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const { version } = JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
);
const folder = path.join(root, 'out/make/squirrel.windows/x64');
const filename = updatePackageName(version);
const file = path.join(folder, filename);
const key = createPrivateKey(fs.readFileSync(0));
if (
  key.asymmetricKeyType !== 'ed25519' ||
  createPublicKey(key)
    .export({ format: 'der', type: 'spki' })
    .toString('base64') !== process.env.DOAL_UPDATE_PUBLIC_KEY?.trim()
)
  throw Error('The signing identity must match the pinned update key.');
const hash = createHash('sha256');
const squirrel = createHash('sha1');
let size = 0;
for await (const part of fs.createReadStream(file)) {
  hash.update(part);
  squirrel.update(part);
  size += part.length;
  if (size > maxPackageBytes)
    throw Error('The Squirrel package exceeds the update size limit.');
}
const sha256 = hash.digest('hex');
const line = fs
  .readFileSync(path.join(folder, 'RELEASES'), 'utf8')
  .split(/\r?\n/)
  .map((row) => row.trim().split(/\s+/))
  .filter((row) => row[1] === filename);
if (
  size < 1 ||
  line.length !== 1 ||
  line[0][0].toLowerCase() !== squirrel.digest('hex') ||
  line[0][2] !== String(size)
)
  throw Error(
    'The package does not match the generated Squirrel RELEASES file.',
  );
const signature = sign(
  null,
  updatePayload(version, sha256, size),
  key,
).toString('base64');
fs.writeFileSync(
  path.join(folder, updateManifestName),
  JSON.stringify({ sha256, size, signature }) + '\n',
  { flag: 'wx' },
);
