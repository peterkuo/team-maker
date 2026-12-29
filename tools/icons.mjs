// Muji-inspired 2x2 grouped team cards icon with distinct color stripes.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function inRoundedRect(px, py, x0, y0, x1, y1, r) {
  const cx = Math.max(x0 + r, Math.min(x1 - r, px));
  const cy = Math.max(y0 + r, Math.min(y1 - r, py));
  return Math.hypot(px - cx, py - cy) <= r;
}

const BG = 0x315646;
const CARD = 0xfffef9;
const LINE = 0xd6d4c8;
const STRIPES = [0x315646, 0x8c4a32, 0x475b6b, 0x9b763c];

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const boxes = [
    [0.14, 0.15, 0.47, 0.47, STRIPES[0]],
    [0.53, 0.15, 0.86, 0.47, STRIPES[1]],
    [0.14, 0.53, 0.47, 0.85, STRIPES[2]],
    [0.53, 0.53, 0.86, 0.85, STRIPES[3]]
  ];

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = (x + 0.5) / n;
      const py = (y + 0.5) / n;
      let col = BG;

      for (const [x0, y0, x1, y1, stripe] of boxes) {
        if (inRoundedRect(px, py, x0, y0, x1, y1, 0.045)) {
          col = px < x0 + 0.055 ? stripe : CARD;
          if (px >= x0 + 0.095 && px <= x1 - 0.05) {
            const ry = (py - y0) / (y1 - y0);
            if ((ry > 0.25 && ry < 0.34) || (ry > 0.50 && ry < 0.59) || (ry > 0.73 && ry < 0.81)) {
              col = ry < 0.36 ? stripe : LINE;
            }
          }
        }
      }
      data.writeUIntBE(col, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
