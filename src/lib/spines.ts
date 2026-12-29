/** The shelf seen as in a real bookcase: only the backs of things. Sizes and colours of each. */
import type { Item, ItemType } from './model';
import { chance } from './decor/glow';

/** Old library cloth: used until a cover gives its own colour. */
const CLOTH = ['#6d2430', '#3f4a2a', '#4a2c1f', '#22384f', '#5a3a6b', '#7a4a24', '#2f4f46', '#8a6a2f', '#432338', '#39414f'];

export const SPINE_GAP = 3;

export interface SpineSize { w: number; h: number }

/** Each thing keeps its own thickness and height. A collection is one thick volume. */
export function spineSize(i: Pick<Item, 'id' | 'type'>, collection: boolean, small: boolean): SpineSize {
  const a = chance(i.id, 1);
  const b = chance(i.id, 2);
  const paper = PAPER.has(i.type);
  const w = collection ? 66 + Math.round(a * 12) : paper ? 40 + Math.round(a * 18) : 38 + Math.round(a * 6);
  const h = collection ? 262 : paper ? 226 + Math.round(b * 40) : 214 + Math.round(b * 8);
  return { w, h: Math.round(h * (small ? 0.86 : 1)) };
}
const PAPER = new Set<ItemType>(['book', 'fanfiction', 'article']);

/** As many as fit on each board, by their real thickness. */
export function packRows<T>(list: readonly T[], width: (t: T) => number, room: number, gap = SPINE_GAP): T[][] {
  const out: T[][] = [];
  let used = Infinity;
  for (const t of list) {
    const w = width(t);
    if (used + gap + w > room) {
      out.push([t]);
      used = w;
    } else {
      out.at(-1)!.push(t);
      used += gap + w;
    }
  }
  return out.length ? out : [[]];
}

export const clothOf = (id: string) => CLOTH[Math.floor(chance(id, 3) * CLOTH.length)]!;

/** The strongest colour of a cover, calmed down to look like cloth or card, dark enough for light lettering. */
export function mainColor(px: ArrayLike<number>): string | null {
  const bins = new Map<number, [number, number, number, number]>();
  for (let i = 0; i + 3 < px.length; i += 4) {
    const [r, g, b] = [px[i]!, px[i + 1]!, px[i + 2]!];
    if (px[i + 3]! < 128) continue;
    const max = Math.max(r, g, b);
    const sat = max ? (max - Math.min(r, g, b)) / max : 0;
    const k = ((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6);
    const w = 0.25 + sat * (max / 255);
    const v = bins.get(k) ?? [0, 0, 0, 0];
    bins.set(k, [v[0] + r * w, v[1] + g * w, v[2] + b * w, v[3] + w]);
  }
  const best = [...bins.values()].sort((a, b) => b[3] - a[3])[0];
  if (!best) return null;
  const c = [best[0] / best[3], best[1] / best[3], best[2] / best[3]];
  const lum = c[0]! * 0.3 + c[1]! * 0.59 + c[2]! * 0.11;
  const k = lum > 92 ? 92 / lum : 1;
  return `#${c.map((v) => Math.round(Math.max(22, (v * 0.88 + lum * 0.12) * k)).toString(16).padStart(2, '0')).join('')}`;
}

const known = new WeakMap<Blob, Promise<string | null>>();
let busy: Promise<unknown> = Promise.resolve();

/** One cover at a time, so a long shelf doesn't hold up the page. */
export function coverColor(cover: Blob): Promise<string | null> {
  const had = known.get(cover);
  if (had) return had;
  const next = busy.then(async () => {
    const bmp = await createImageBitmap(cover, { resizeWidth: 14, resizeHeight: 20 });
    const c = Object.assign(document.createElement('canvas'), { width: 14, height: 20 });
    const g = c.getContext('2d', { willReadFrequently: true });
    g?.drawImage(bmp, 0, 0);
    bmp.close();
    return g ? mainColor(g.getImageData(0, 0, 14, 20).data) : null;
  }).catch(() => null);
  busy = next;
  known.set(cover, next);
  return next;
}
