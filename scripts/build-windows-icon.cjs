const fs = require('node:fs');
const path = require('node:path');
const { app, nativeImage } = require('electron');
const source = path.resolve(__dirname, '../src/assets/doal-logo.png');
const target = path.resolve(__dirname, '../assets/doal.ico');

function frame(logo, size) {
  const bitmap = logo.resize({ width: size, height: size, quality: 'best' }).toBitmap();
  const stride = Math.ceil(size / 32) * 4;
  const dib = Buffer.alloc(40 + (4 * size + stride) * size);
  dib.writeUInt32LE(40, 0);
  dib.writeInt32LE(size, 4);
  dib.writeInt32LE(size * 2, 8);
  dib.writeUInt16LE(1, 12);
  dib.writeUInt16LE(32, 14);
  const mask = 40 + bitmap.length;
  for (let y = 0; y < size; y++) {
    const row = (size - y - 1) * size * 4;
    for (let x = 0; x < size; x++) {
      const from = row + x * 4;
      const to = 40 + (y * size + x) * 4;
      const alpha = bitmap[from + 3];
      dib[to + 3] = alpha;
      // Electron supplies premultiplied BGRA. ICO stores straight alpha.
      if (alpha) {
        for (let channel = 0; channel < 3; channel++)
          dib[to + channel] = Math.min(255, Math.round(bitmap[from + channel] * 255 / alpha));
      } else dib[mask + y * stride + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return dib;
}

app.whenReady().then(() => {
  const logo = nativeImage.createFromPath(source);
  if (logo.isEmpty()) throw Error('DOAL logo could not be opened.');
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  const images = sizes.map((size, index) => {
    const image = frame(logo, size);
    const entry = 6 + index * 16;
    header[entry] = header[entry + 1] = size % 256;
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(image.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += image.length;
    return image;
  });
  fs.writeFileSync(target, Buffer.concat([header, ...images]));
  app.exit(0);
}).catch(error => {
  console.error(error);
  app.exit(1);
});
