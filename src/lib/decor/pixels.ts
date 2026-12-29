/**
 * Pixel art made on the device: decorations whose colour you choose, small
 * things from the emoji set, and your own photos. Drawn once, then remembered.
 */
const INK: [number, number, number] = [29, 18, 13];
const kept = new Map<string, string>();

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d', { willReadFrequently: true });
  return g && [c, g];
}

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(Math.min(255, Math.max(0, amt > 0 ? c + (255 - c) * amt : c * (1 + amt))));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Hard edges, slightly muted colours, and the dark outline everything on the shelf has. */
function finish(g: CanvasRenderingContext2D, w: number, h: number, mute = 0): void {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const on = d[i * 4 + 3]! > 110;
    solid[i] = on ? 1 : 0;
    if (!on) continue;
    const l = d[i * 4]! * 0.3 + d[i * 4 + 1]! * 0.59 + d[i * 4 + 2]! * 0.11;
    for (let c = 0; c < 3; c++) {
      const v = d[i * 4 + c]! * (1 - mute) + l * mute;
      d[i * 4 + c] = mute ? Math.round(v / 17) * 17 : v;
    }
    d[i * 4 + 3] = 255;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (solid[i]) continue;
    const near = (x > 0 && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || (y > 0 && solid[i - w]) || (y < h - 1 && solid[i + w]);
    if (near) [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]] = INK;
    d[i * 4 + 3] = near ? 255 : 0;
  }
  g.putImageData(img, 0, 0);
}

/** An emoji as a small pixel sprite. */
export function pixelGlyph(glyph: string): string {
  const key = `g:${glyph}`;
  const had = kept.get(key);
  if (had !== undefined) return had;
  const N = 30;
  const big = canvas(N * 4, N * 4);
  const small = canvas(N, N);
  if (!big || !small) return '';
  big[1].font = `${N * 3.1}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
  big[1].textAlign = 'center';
  big[1].textBaseline = 'middle';
  big[1].fillText(glyph, N * 2, N * 2.1);
  small[1].imageSmoothingQuality = 'high';
  small[1].drawImage(big[0], 0, 0, N, N);
  finish(small[1], N, N, 0.18);
  const url = small[0].toDataURL();
  kept.set(key, url);
  return url;
}

export const BULBS = 11;
const LIGHTS = { w: 248, h: 48 };
/** How far down the wire is, across the picture. */
const wire = (t: number) => 9 + Math.sin(t * Math.PI * 2) * 7 + Math.sin(t * Math.PI * 5) * 1.5;
/** Where a fairy light hangs on its wire, as parts of the picture. */
export function bulbAt(i: number): [number, number] {
  const t = (i + 0.5) / BULBS;
  return [t, (wire(t) + 13) / LIGHTS.h];
}

export type Drawn = 'lights' | 'garland' | 'ivy' | 'bookends' | 'stack' | 'box';
export const DRAWN_SIZE: Record<Drawn, [number, number]> = {
  lights: [LIGHTS.w, LIGHTS.h], garland: [248, 52], ivy: [248, 104], bookends: [26, 38], stack: [36, 27], box: [36, 28],
};

/** A filled round shape, in whole pixels. */
function blob(g: CanvasRenderingContext2D, color: string, x: number, y: number, rx: number, ry: number): void {
  g.fillStyle = color;
  for (let j = -ry; j <= ry; j++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.4)) ** 2)));
    g.fillRect(Math.round(x) - half, Math.round(y) + j, half * 2 + 1, 1);
  }
}

/** Five points, a light vein and a darker side. */
const LEAF = ['....o....', '...ooo...', 'oo.oooo.o', 'oooohooxx', 'ooohoooxx', '.oohooxx.', '..ohoxx..', '...hxx...', '....x....'];
function leaf(g: CanvasRenderingContext2D, x: number, y: number, flip: boolean, c: string): void {
  const col = { o: c, h: shade(c, 0.4), x: shade(c, -0.32) } as Record<string, string>;
  LEAF.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === '.') return;
    g.fillStyle = col[ch]!;
    g.fillRect(flip ? x - i : x + i, y + j, 1, 1);
  }));
}

const DRAW: Record<Drawn, (g: CanvasRenderingContext2D, c: string, w: number, h: number) => void> = {
  lights(g, c, w) {
    for (let x = 1; x < w - 1; x++) {
      g.fillStyle = x % 5 < 2 ? '#7a5a3c' : '#54402c';
      g.fillRect(x, Math.round(wire(x / w)), 1, 1);
    }
    for (let i = 0; i < BULBS; i++) {
      const t = (i + 0.5) / BULBS;
      const x = Math.round(t * w);
      const y = Math.round(wire(t));
      g.fillStyle = '#6b4a2c';
      g.fillRect(x - 1, y + 1, 3, 5);
      g.fillStyle = '#a87a44';
      g.fillRect(x - 1, y + 3, 3, 1);
      blob(g, shade(c, -0.12), x, y + 11, 4, 5);
      blob(g, c, x, y + 10, 3, 4);
      blob(g, shade(c, 0.6), x - 1, y + 10, 1, 2);
    }
  },
  garland(g, c, w) {
    const y = (t: number) => Math.round(3 + 110 * t * (1 - t));
    for (let i = 0; i < 9; i++) {
      const x = Math.round(((i + 0.5) / 9) * w);
      const top = y((i + 0.5) / 9);
      const col = i % 2 ? '#e2cfa4' : c;
      for (let r = 0; r < 19; r++) {
        const half = Math.round(9 - r * 0.47);
        g.fillStyle = col;
        g.fillRect(x - half, top + r, half * 2 + 1, 1);
        g.fillStyle = shade(col, 0.25);
        g.fillRect(x - half + 1, top + r, 1, 1);
        g.fillStyle = shade(col, -0.28);
        g.fillRect(x + half - 1, top + r, 2, 1);
      }
      blob(g, i % 2 ? shade(c, 0.1) : '#d9a852', x, top + 6, 2, 2);
    }
    for (let x = 1; x < w - 1; x++) {
      g.fillStyle = x % 5 < 2 ? '#94724a' : '#6a5036';
      g.fillRect(x, y(x / w), 1, 2);
    }
  },
  ivy(g, c, w) {
    const strands: [number, number][] = [[16, 70], [54, 44], [96, 84], [140, 56], [184, 78], [228, 38]];
    for (let x = 1; x < w - 1; x++) {
      g.fillStyle = x % 6 < 2 ? '#7a5a3c' : '#54402c';
      g.fillRect(x, 3 + Math.round(Math.sin(x / 13) * 1.5), 1, 2);
    }
    for (let x = 4, k = 0; x < w - 8; x += 15, k++) leaf(g, x, 2 + (k % 3), k % 2 === 1 && x > 8, k % 3 ? c : shade(c, 0.15));
    strands.forEach(([x, len], n) => {
      const at = (y: number) => x + Math.round(Math.sin(y / 13 + n) * 3);
      g.fillStyle = shade(c, -0.45);
      for (let y = 4; y < len; y++) g.fillRect(at(y), y, 1, 1);
      for (let k = 0; k * 9 + 10 < len; k++) {
        const y = 10 + k * 9;
        leaf(g, at(y) + (k % 2 ? 1 : -1), y, k % 2 === 0, (k + n) % 3 === 0 ? shade(c, 0.18) : (k + n) % 3 === 1 ? c : shade(c, -0.15));
      }
    });
  },
  bookends(g, c) {
    g.fillStyle = c;
    g.fillRect(2, 2, 9, 34);
    g.fillRect(2, 30, 22, 6);
    g.fillStyle = shade(c, 0.35);
    g.fillRect(2, 2, 2, 34);
    g.fillRect(4, 30, 20, 1);
    g.fillStyle = shade(c, -0.35);
    g.fillRect(9, 4, 2, 26);
    g.fillRect(4, 34, 20, 2);
    g.fillStyle = shade(c, 0.6);
    g.fillRect(6, 10, 2, 2);
    g.fillRect(5, 12, 4, 2);
    g.fillRect(6, 14, 2, 2);
  },
  stack(g, c) {
    const book = (x: number, y: number, w: number, col: string, hi: string, lo: string) => {
      g.fillStyle = col;
      g.fillRect(x, y, w, 7);
      g.fillStyle = hi;
      g.fillRect(x, y, w, 1);
      g.fillStyle = lo;
      g.fillRect(x, y + 6, w, 1);
      g.fillStyle = '#e8d6b0';
      g.fillRect(x + w - 3, y + 1, 3, 5);
      g.fillStyle = '#d9a852';
      g.fillRect(x + 4, y + 1, 1, 5);
      g.fillRect(x + 8, y + 1, 1, 5);
    };
    book(6, 1, 25, shade(c, -0.35), shade(c, -0.1), shade(c, -0.55));
    book(1, 9, 29, shade(c, 0.3), shade(c, 0.5), shade(c, 0));
    book(4, 17, 30, c, shade(c, 0.25), shade(c, -0.3));
  },
  box(g, c) {
    g.fillStyle = c;
    g.fillRect(3, 8, 30, 18);
    g.fillStyle = shade(c, -0.18);
    g.fillRect(1, 2, 34, 6);
    g.fillStyle = shade(c, 0.3);
    g.fillRect(1, 2, 34, 1);
    g.fillRect(3, 9, 1, 17);
    g.fillStyle = shade(c, -0.35);
    g.fillRect(3, 8, 30, 1);
    g.fillRect(31, 9, 2, 17);
    g.fillRect(3, 24, 30, 2);
    g.fillStyle = shade(c, 0.6);
    g.fillRect(13, 13, 10, 6);
    g.fillStyle = '#6b4a2c';
    g.fillRect(15, 15, 6, 1);
    g.fillRect(15, 17, 4, 1);
  },
};

export function pixelDrawing(kind: Drawn, color: string): string {
  const key = `d:${kind}:${color}`;
  const had = kept.get(key);
  if (had !== undefined) return had;
  const [w, h] = DRAWN_SIZE[kind];
  const c = canvas(w, h);
  if (!c) return '';
  DRAW[kind](c[1], /^#[0-9a-f]{6}$/i.test(color) ? color : '#b08d57', w, h);
  finish(c[1], w, h);
  const url = c[0].toDataURL();
  kept.set(key, url);
  return url;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A photo of yours as pixel art. The photo itself is kept as it is, so this can be switched off again. */
export async function pixelPhoto(src: string, wide = 44): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const w = Math.min(wide, img.naturalWidth);
  const h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * w));
  const c = canvas(w, h);
  if (!c) return src;
  c[1].imageSmoothingQuality = 'high';
  c[1].drawImage(img, 0, 0, w, h);
  const data = c[1].getImageData(0, 0, w, h);
  const step = 32;
  for (let i = 0; i < w * h; i++) {
    const dither = (BAYER[((i / w) | 0) % 4 * 4 + (i % w) % 4]! / 16 - 0.5) * step * 0.7;
    const l = data.data[i * 4]! * 0.3 + data.data[i * 4 + 1]! * 0.59 + data.data[i * 4 + 2]! * 0.11;
    for (let k = 0; k < 3; k++) data.data[i * 4 + k] = Math.round((data.data[i * 4 + k]! * 0.9 + l * 0.1 + dither) / step) * step;
  }
  c[1].putImageData(data, 0, 0);
  return c[0].toDataURL();
}
