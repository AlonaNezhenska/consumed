/** Several things on a page picked at once: copied, pasted, moved and deleted together. */
import { newId } from '../model';
import { copyBlock } from './history';
import { PAGE_LIMITS, type Block, type Page, type Stroke } from './page';

export interface Picked {
  /** Ids of text boxes, photos and stickers. */
  blocks: string[];
  /** Which drawn lines, by their place in the page's list. */
  ink: number[];
}
export const NONE: Picked = { blocks: [], ink: [] };
export const howMany = (p: Picked) => p.blocks.length + p.ink.length;
export const everything = (page: Page): Picked => ({ blocks: page.blocks.map((b) => b.id), ink: page.strokes.map((_, i) => i) });

/** "3 things", counting a drawing as one thing however many lines it has. */
export function countLabel(blocks: number, lines: number): string {
  const n = blocks + (lines ? 1 : 0);
  return `${n} ${n === 1 ? 'thing' : 'things'}`;
}

export interface Clip {
  /** The page it came from. Pasting there again puts it a little to the side. */
  from: string;
  blocks: Block[];
  strokes: Stroke[];
}
const copyStroke = (s: Stroke): Stroke => ({ ...s, p: [...s.p] });

export function copyPicked(page: Page, picked: Picked): Clip {
  return {
    from: page.id,
    blocks: page.blocks.filter((b) => picked.blocks.includes(b.id)).map(copyBlock),
    strokes: page.strokes.filter((_, i) => picked.ink.includes(i)).map(copyStroke),
  };
}

export function removePicked(page: Page, picked: Picked): void {
  page.blocks = page.blocks.filter((b) => !picked.blocks.includes(b.id));
  page.strokes = page.strokes.filter((_, i) => !picked.ink.includes(i));
}

/** Why it can't all go on the page, or null when it can. `images` is how many photos the notebook would get. */
export function whyNot(page: Page, clip: Clip, imagesAfter: number): string | null {
  if (page.blocks.length + clip.blocks.length > PAGE_LIMITS.blocks) return 'That’s more than fits on this page.';
  if (page.strokes.length + clip.strokes.length > PAGE_LIMITS.strokes) return 'That’s more drawing than fits on this page.';
  if (imagesAfter > PAGE_LIMITS.images) return `A notebook can hold ${PAGE_LIMITS.images} photos.`;
  return null;
}

/** Puts copies on the page, in the same places and on top of what's there. Returns what was added. */
export function paste(page: Page, clip: Clip): Picked {
  const top = Math.max(0, ...page.blocks.map((b) => b.z));
  const order = [...clip.blocks].sort((a, b) => a.z - b.z);
  const blocks = order.map((b, i) => ({ ...copyBlock(b), id: newId(), z: top + 1 + i }));
  const start = page.strokes.length;
  page.blocks.push(...blocks);
  page.strokes = [...page.strokes, ...clip.strokes.map(copyStroke)];
  const added = { blocks: blocks.map((b) => b.id), ink: clip.strokes.map((_, i) => start + i) };
  if (clip.from === page.id) shift(page, added, copyPicked(page, added), 4, 4);
  return added;
}

/**
 * Moves what's picked by dx, dy (% of the page) from where it was in `was`.
 * It stops together at the edges, so nothing changes place within the group.
 */
export function shift(page: Page, picked: Picked, was: Clip, dx: number, dy: number): void {
  const xs = [...was.blocks.map((b) => [b.x, -20, 95]), ...was.strokes.flatMap((s) => s.p.filter((_, i) => i % 2 === 0).map((v) => [v / 10, -5, 105]))];
  const ys = [...was.blocks.map((b) => [b.y, -10, 95]), ...was.strokes.flatMap((s) => s.p.filter((_, i) => i % 2 === 1).map((v) => [v / 13.33, -5, 105]))];
  const hold = (d: number, all: number[][]) => {
    for (const [v, lo, hi] of all) d = Math.min(Math.max(d, Math.min(0, lo! - v!)), Math.max(0, hi! - v!));
    return Math.round(d * 10) / 10;
  };
  const [mx, my] = [hold(dx, xs), hold(dy, ys)];
  const old = new Map(was.blocks.map((b) => [b.id, b]));
  for (const b of page.blocks) {
    const o = old.get(b.id);
    if (o) [b.x, b.y] = [Math.round((o.x + mx) * 10) / 10, Math.round((o.y + my) * 10) / 10];
  }
  picked.ink.forEach((at, i) => {
    const o = was.strokes[i];
    if (o && page.strokes[at]) page.strokes[at] = { ...o, p: o.p.map((v, n) => Math.round(v + (n % 2 ? my * 13.33 : mx * 10))) };
  });
}

/** What was copied last. Kept while the app is open, so it can go into another notebook. */
let held: Clip | null = null;
export const heldClip = () => held;
export const holdClip = (c: Clip | null) => void (held = c);
