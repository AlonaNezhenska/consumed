// Draws the app icons (the favicon's three books) as PNGs, with no
// dependencies: a tiny rasteriser plus Node's built-in zlib.
// Run: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const BG = [0x7a, 0x4a, 0x2b];
const BOOKS = [
  // x, y, w, h, color, rotation (degrees) around (22,16), in the 32x32 favicon grid
  [8, 7, 5, 18, [0xf6, 0xef, 0xe6], 0],
  [14.5, 9, 4, 16, [0xe2, 0xb7, 0x7a], 0],
  [20, 6, 4.5, 19, [0xf6, 0xef, 0xe6], 8],
];

function inRoundRect(px, py, x, y, w, h, r) {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}

function draw(size, { rounded, scale }) {
  const px = Buffer.alloc(size * size * 4);
  const SS = 4; // supersampling for smooth edges
  const unit = (size * scale) / 32;
  const off = (size - size * scale) / 2;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const X = i + (sx + 0.5) / SS, Y = j + (sy + 0.5) / SS;
          if (rounded && !inRoundRect(X, Y, 0, 0, size, size, (size * 7) / 32)) continue;
          let c = BG;
          const fx = (X - off) / unit, fy = (Y - off) / unit;
          for (const [x, y, w, h, col, deg] of BOOKS) {
            let qx = fx, qy = fy;
            if (deg) {
              const t = (-deg * Math.PI) / 180, dx = fx - 22, dy = fy - 16;
              qx = 22 + dx * Math.cos(t) - dy * Math.sin(t);
              qy = 16 + dx * Math.sin(t) + dy * Math.cos(t);
            }
            if (inRoundRect(qx, qy, x, y, w, h, 1)) c = col;
          }
          r += c[0]; g += c[1]; b += c[2]; a += 255;
        }
      }
      const n = SS * SS, k = (j * size + i) * 4;
      px[k] = a ? (r / (a / 255)) | 0 : 0;
      px[k + 1] = a ? (g / (a / 255)) | 0 : 0;
      px[k + 2] = a ? (b / (a / 255)) | 0 : 0;
      px[k + 3] = (a / n) | 0;
    }
  }
  return png(size, px);
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const byte of buf) {
    c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = {
  'public/icon-192.png': draw(192, { rounded: true, scale: 1 }),
  'public/icon-512.png': draw(512, { rounded: true, scale: 1 }),
  // Maskable: full bleed, artwork inside the 80% safe zone.
  'public/icon-maskable-512.png': draw(512, { rounded: false, scale: 0.72 }),
  'public/apple-touch-icon.png': draw(180, { rounded: false, scale: 0.9 }),
};
for (const [path, buf] of Object.entries(out)) {
  writeFileSync(path, buf);
  console.log(path, buf.length, 'bytes');
}
