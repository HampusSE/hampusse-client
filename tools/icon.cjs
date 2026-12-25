// Rasterize the mark into a multi-size Windows icon.
const fs = require('node:fs');
const sizes = [16, 24, 32, 48, 64, 128, 256];
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
const images = sizes.map((size, index) => {
  const stride = Math.ceil(size / 32) * 4;
  const bitmap = Buffer.alloc(40 + size * size * 4 + stride * size);
  bitmap.writeUInt32LE(40, 0);
  bitmap.writeUInt32LE(size, 4);
  bitmap.writeUInt32LE(2 * size, 8);
  bitmap.writeUInt16LE(1, 12);
  bitmap.writeUInt16LE(32, 14);
  bitmap.writeUInt32LE(size * size * 4, 20);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const p = 40 + ((size - y - 1) * size + x) * 4;
      let alpha = 0,
        lime = 0;
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          const a = ((x + (i + 0.5) / 4) / size - 0.5) * 46,
            b = ((y + (j + 0.5) / 4) / size - 0.5) * 46;
          if (Math.hypot(Math.max(0, Math.abs(a) - 13), Math.max(0, Math.abs(b) - 13)) > 9)
            continue;
          alpha++;
          const t = Math.max(-6, Math.min(6, (a - b) / 2));
          if (
            (Math.abs(Math.hypot(a, b) - 14) < 3 && !(a > 2 && b < -2)) ||
            Math.hypot(a - t, b + t) < 3 ||
            Math.hypot(a - 13, b + 13) < 4.2
          )
            lime++;
        }
      if (alpha) {
        const ratio = lime / alpha;
        bitmap[p] = 19 + 101 * ratio;
        bitmap[p + 1] = 23 + 215 * ratio;
        bitmap[p + 2] = 20 + 206 * ratio;
        bitmap[p + 3] = (255 * alpha) / 16;
      }
    }
  const h = 6 + index * 16;
  header[h] = header[h + 1] = size % 256;
  header.writeUInt16LE(1, h + 4);
  header.writeUInt16LE(32, h + 6);
  header.writeUInt32LE(bitmap.length, h + 8);
  header.writeUInt32LE(offset, h + 12);
  offset += bitmap.length;
  if ([16, 32, 48, 128].includes(size)) writePng(size, bitmap);
  return bitmap;
});
fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/client.ico', Buffer.concat([header, ...images]));

function writePng(size, bitmap) {
  const { deflateSync, crc32 } = require('node:zlib');
  function chunk(tag, data) {
    const buffer = Buffer.alloc(data.length + 12);
    buffer.writeUInt32BE(data.length);
    buffer.write(tag, 4);
    data.copy(buffer, 8);
    buffer.writeUInt32BE(crc32(buffer.subarray(4, -4)), buffer.length - 4);
    return buffer;
  }
  const meta = Buffer.alloc(13);
  meta.writeUInt32BE(size);
  meta.writeUInt32BE(size, 4);
  meta[8] = 8;
  meta[9] = 6;
  const scanlines = Buffer.alloc(size * (size * 4 + 1));
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) {
      const pos = 40 + ((size - row - 1) * size + col) * 4;
      const dest = row * (size * 4 + 1) + 1 + col * 4;
      scanlines.set([bitmap[pos + 2], bitmap[pos + 1], bitmap[pos], bitmap[pos + 3]], dest);
    }
  fs.writeFileSync(
    'extension/icon' + size + '.png',
    Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'),
      chunk('IHDR', meta),
      chunk('IDAT', deflateSync(scanlines)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}
