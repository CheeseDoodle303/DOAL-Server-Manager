const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const extract = require('@electron-internal/extract-zip').default;
const {createPortableArchive} = require('../scripts/reproducible-portable.cjs');

async function fixture(t) {
  const parent = path.resolve(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent, 'doal-portable-test-'));
  t.after(async () => {
    if (path.dirname(path.resolve(root)) !== parent || !path.basename(root).startsWith('doal-portable-test-')) throw Error('Unexpected fixture cleanup path.');
    await fs.rm(root, {recursive: true, force: true});
  });
  return root;
}
const windows = {skip: process.platform !== 'win32'};

test('portable archives reproduce fixed dates and preserve paths and bytes', windows, async t => {
  const root = await fixture(t);
  const first = path.join(root, 'first/doal-win32-x64'), second = path.join(root, 'second/doal-win32-x64');
  const files = [['A.txt', 'first file'], ['unicode-✓.txt', 'Unicode content']];
  for (const [index, directory] of [first, second].entries()) {
    await fs.mkdir(directory, {recursive: true});
    for (const [name, text] of (index ? [...files].reverse() : files)) {
      await fs.writeFile(path.join(directory, name), text);
      await fs.utimes(path.join(directory, name), 946684800 + index * 1000, 946684800 + index * 1000);
    }
    await fs.mkdir(path.join(directory, 'empty'));
  }
  const originalTime = (await fs.stat(path.join(first, 'A.txt'))).mtimeMs;
  const a = path.join(root, 'first.zip'), b = path.join(root, 'second.zip');
  await createPortableArchive(first, a, 1735689600);
  await createPortableArchive(second, b, 1735689600);
  assert.deepEqual(await fs.readFile(a), await fs.readFile(b));
  assert.equal((await fs.stat(path.join(first, 'A.txt'))).mtimeMs, originalTime);
  const extracted = path.join(root, 'extracted');
  await fs.mkdir(extracted);
  await extract(a, {dir: extracted});
  for (const [name, text] of files) assert.equal(await fs.readFile(path.join(extracted, 'doal-win32-x64', name), 'utf8'), text);
  assert((await fs.stat(path.join(extracted, 'doal-win32-x64/empty'))).isDirectory());
});

test('portable archive creation preserves an existing destination file', windows, async t => {
  const root = await fixture(t), directory = path.join(root, 'doal-win32-x64'), destination = path.join(root, 'existing.zip');
  await fs.mkdir(directory);
  await fs.writeFile(destination, 'preserve this file');
  await assert.rejects(createPortableArchive(directory, destination, 1735689600), /Portable archive creation failed/);
  assert.equal(await fs.readFile(destination, 'utf8'), 'preserve this file');
});

test('portable archive creation requires a representable source date', windows, async () => {
  await assert.rejects(createPortableArchive('unused', 'unused.zip', NaN), /Source date/);
});
