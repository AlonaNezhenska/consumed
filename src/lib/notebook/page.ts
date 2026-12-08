/**
 * A notebook page: free-form text boxes, photos and stickers that can
 * overlap, plus pen strokes drawn on top. Positions are percentages of the
 * page (x, y, w), so a page looks the same at any size.
 *
 * Text is stored as "runs" (plain text plus an optional highlight colour
 * and quote flag), never as HTML. It is turned into DOM nodes one by one,
 * so nothing typed or imported can become markup or script.
 */

export const HIGHLIGHTS = ['pink', 'peach', 'butter', 'mint', 'sky', 'lilac'] as const;
export type Highlight = (typeof HIGHLIGHTS)[number];
export const HIGHLIGHT_LABELS: Record<Highlight, string> = {
  pink: 'Pink', peach: 'Peach', butter: 'Yellow', mint: 'Mint', sky: 'Blue', lilac: 'Lilac',
};

export const PENS = ['ink', 'red', 'olive', 'navy', 'rose', 'gold'] as const;
export type Pen = (typeof PENS)[number];
export const PEN_LABELS: Record<Pen, string> = {
  ink: 'Black ink', red: 'Red', olive: 'Olive', navy: 'Navy', rose: 'Rose', gold: 'Gold',
};

export const FONTS = ['hand', 'script', 'serif', 'type'] as const;
export type Font = (typeof FONTS)[number];
export const FONT_LABELS: Record<Font, string> = { hand: 'Handwriting', script: 'Script', serif: 'Book', type: 'Typewriter' };

export const PAPERS = ['plain', 'grid', 'dots', 'lines'] as const;
export type Paper = (typeof PAPERS)[number];
export const PAPER_LABELS: Record<Paper, string> = { plain: 'Plain', grid: 'Grid', dots: 'Dots', lines: 'Lines' };

/** Stickers are emoji drawn large: no image files, nothing fetched. */
export const STICKERS = ['★', '♥', '✿', '☕', '📖', '🎬', '🌙', '✨', '🍒', '🌷', '🎀', '📌', '☁️', '🍂', '🫖', '🕯️'] as const;

export const FRAMES = ['tape', 'polaroid', 'clip', 'plain'] as const;
export type Frame = (typeof FRAMES)[number];
export const FRAME_LABELS: Record<Frame, string> = { tape: 'Washi tape', polaroid: 'Polaroid', clip: 'Paper clip', plain: 'No frame' };

export const PAGE_LIMITS = {
  pages: 60,
  blocks: 80,
  text: 10_000,
  runs: 500,
  strokes: 600,
  points: 4000,
  images: 40,
} as const;

export interface Run {
  t: string;
  hl?: Highlight;
  q?: true;
}

interface Base {
  id: string;
  /** Left and top edge, % of page width / height. */
  x: number;
  y: number;
  /** Width, % of page width. */
  w: number;
  /** Rotation in degrees, -45..45. */
  r: number;
  /** Stacking order; higher is on top. */
  z: number;
}

export interface TextBlock extends Base {
  kind: 'text';
  runs: Run[];
  font: Font;
  /** Font size step, 1 (small) to 5 (title). */
  size: number;
  pen: Pen;
}

export interface ImageBlock extends Base {
  kind: 'image';
  image: Blob;
  frame: Frame;
}

export interface StickerBlock extends Base {
  kind: 'sticker';
  s: string;
}

export type Block = TextBlock | ImageBlock | StickerBlock;

export interface Stroke {
  pen: Pen;
  /** Line width in page units (page is 1000 wide). */
  size: number;
  /** Flat list of x, y pairs, in page units (0..1000 wide, 0..1333 tall). */
  p: number[];
}

export interface Page {
  id: string;
  paper: Paper;
  blocks: Block[];
  strokes: Stroke[];
}

export const PAGE_W = 1000;
export const PAGE_H = 1333;

import { newId } from '../model';

const uuid = () => newId();

// --- Text runs ----------------------------------------------------------

export const plainText = (runs: Run[]) => runs.map((r) => r.t).join('');

const sameMark = (a: Run, b: Run) => a.hl === b.hl && a.q === b.q;

/** Joins neighbours with the same marks and drops empty runs. */
export function normalize(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    if (!r.t) continue;
    const last = out[out.length - 1];
    if (last && sameMark(last, r)) last.t += r.t;
    else out.push({ t: r.t, ...(r.hl ? { hl: r.hl } : {}), ...(r.q ? { q: true as const } : {}) });
  }
  return out;
}

/**
 * Applies a change to the characters from start to end:
 * a highlight colour, null to remove the highlight, or a quote on/off.
 */
export function mark(runs: Run[], start: number, end: number, change: { hl?: Highlight | null; q?: boolean }): Run[] {
  if (end <= start) return runs;
  const out: Run[] = [];
  let pos = 0;
  for (const r of runs) {
    const a = pos;
    const b = pos + r.t.length;
    pos = b;
    if (b <= start || a >= end) {
      out.push({ ...r });
      continue;
    }
    const s = Math.max(start, a) - a;
    const e = Math.min(end, b) - a;
    if (s > 0) out.push({ ...r, t: r.t.slice(0, s) });
    const mid: Run = { ...r, t: r.t.slice(s, e) };
    if (change.hl !== undefined) {
      if (change.hl === null) delete mid.hl;
      else mid.hl = change.hl;
    }
    if (change.q !== undefined) {
      if (change.q) mid.q = true;
      else delete mid.q;
    }
    out.push(mid);
    if (e < r.t.length) out.push({ ...r, t: r.t.slice(e) });
  }
  return normalize(out);
}

/** True if every character in the range is already a quote. */
export function isAllQuote(runs: Run[], start: number, end: number): boolean {
  let pos = 0;
  for (const r of runs) {
    const a = pos;
    pos += r.t.length;
    if (pos <= start || a >= end) continue;
    if (!r.q) return false;
  }
  return end > start;
}

/** Quotes on a set of pages, in page order. Neighbouring quote runs join. */
export function quotesOf(pages: Page[] | undefined): string[] {
  const out: string[] = [];
  for (const page of pages ?? []) {
    for (const b of [...page.blocks].sort((a, c) => a.y - c.y || a.x - c.x)) {
      if (b.kind !== 'text') continue;
      let current = '';
      for (const r of b.runs) {
        if (r.q) current += r.t;
        else if (current) {
          out.push(current.trim());
          current = '';
        }
      }
      if (current.trim()) out.push(current.trim());
    }
  }
  return out.filter(Boolean);
}

// --- New pages and blocks -----------------------------------------------

export function newText(over: Partial<TextBlock> = {}): TextBlock {
  return { id: uuid(), kind: 'text', x: 10, y: 40, w: 60, r: 0, z: 1, runs: [], font: 'hand', size: 2, pen: 'ink', ...over };
}

export function newSticker(s: string, over: Partial<StickerBlock> = {}): StickerBlock {
  return { id: uuid(), kind: 'sticker', x: 70, y: 8, w: 12, r: -8, z: 5, s, ...over };
}

export function newImage(image: Blob, over: Partial<ImageBlock> = {}): ImageBlock {
  return { id: uuid(), kind: 'image', x: 20, y: 30, w: 50, r: -3, z: 2, image, frame: 'tape', ...over };
}

/** The first page of a book: its title, author and cover, ready to write around. */
export function firstPage(item: { title: string; creator?: string; cover?: Blob }): Page {
  const blocks: Block[] = [
    newText({ x: 8, y: 5, w: 84, size: 5, font: 'script', runs: [{ t: item.title.slice(0, 200) }], z: 3 }),
  ];
  if (item.creator) blocks.push(newText({ x: 10, y: 17, w: 70, size: 2, font: 'hand', pen: 'olive', runs: [{ t: `by ${item.creator.slice(0, 200)}` }], z: 3 }));
  if (item.cover) blocks.push(newImage(item.cover, { x: 52, y: 26, w: 38, r: 4, frame: 'tape', z: 2 }));
  blocks.push(newText({ x: 8, y: item.cover ? 30 : 28, w: item.cover ? 40 : 80, size: 2, z: 4 }));
  return { id: uuid(), paper: 'grid', blocks, strokes: [] };
}

export function blankPage(paper: Paper = 'dots'): Page {
  return { id: uuid(), paper, blocks: [newText({ x: 8, y: 6, w: 84 })], strokes: [] };
}

// --- Checking stored or imported pages ----------------------------------

const ID_RE = /^[0-9a-f-]{36}$/i;
const num = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
const only = (o: Record<string, unknown>, keys: string[]) => Object.keys(o).every((k) => keys.includes(k));
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Checks pages from storage or an import. `toImage` turns the stored image
 * value into a Blob (a Blob as-is from storage, a data URL from a backup),
 * or returns null if it isn't a small JPEG, PNG or WebP.
 * Returns null if anything at all is wrong.
 */
export function validatePages(raw: unknown, toImage: (v: unknown) => Blob | null): Page[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > PAGE_LIMITS.pages) return null;
  let images = 0;
  const pages: Page[] = [];
  for (const p of raw) {
    if (!isObj(p) || !only(p, ['id', 'paper', 'blocks', 'strokes'])) return null;
    if (typeof p.id !== 'string' || !ID_RE.test(p.id) || !oneOf(PAPERS, p.paper)) return null;
    if (!Array.isArray(p.blocks) || p.blocks.length > PAGE_LIMITS.blocks) return null;
    if (!Array.isArray(p.strokes) || p.strokes.length > PAGE_LIMITS.strokes) return null;
    const blocks: Block[] = [];
    for (const b of p.blocks) {
      if (!isObj(b) || typeof b.id !== 'string' || !ID_RE.test(b.id)) return null;
      if (!num(b.x, -50, 150) || !num(b.y, -50, 150) || !num(b.w, 2, 150) || !num(b.r, -45, 45) || !num(b.z, 0, 10_000)) return null;
      const base = { id: b.id.toLowerCase(), x: b.x as number, y: b.y as number, w: b.w as number, r: b.r as number, z: b.z as number };
      if (b.kind === 'text') {
        if (!only(b, ['id', 'kind', 'x', 'y', 'w', 'r', 'z', 'runs', 'font', 'size', 'pen'])) return null;
        if (!oneOf(FONTS, b.font) || !oneOf(PENS, b.pen) || !num(b.size, 1, 5) || !Number.isInteger(b.size)) return null;
        if (!Array.isArray(b.runs) || b.runs.length > PAGE_LIMITS.runs) return null;
        const runs: Run[] = [];
        let length = 0;
        for (const r of b.runs) {
          if (!isObj(r) || !only(r, ['t', 'hl', 'q']) || typeof r.t !== 'string') return null;
          if (r.hl !== undefined && !oneOf(HIGHLIGHTS, r.hl)) return null;
          if (r.q !== undefined && r.q !== true) return null;
          length += r.t.length;
          runs.push({ t: r.t, ...(r.hl ? { hl: r.hl as Highlight } : {}), ...(r.q ? { q: true as const } : {}) });
        }
        if (length > PAGE_LIMITS.text) return null;
        blocks.push({ ...base, kind: 'text', runs: normalize(runs), font: b.font, size: b.size as number, pen: b.pen });
      } else if (b.kind === 'image') {
        if (!only(b, ['id', 'kind', 'x', 'y', 'w', 'r', 'z', 'image', 'frame']) || !oneOf(FRAMES, b.frame)) return null;
        const image = toImage(b.image);
        if (!image || ++images > PAGE_LIMITS.images) return null;
        blocks.push({ ...base, kind: 'image', image, frame: b.frame });
      } else if (b.kind === 'sticker') {
        if (!only(b, ['id', 'kind', 'x', 'y', 'w', 'r', 'z', 's']) || !oneOf(STICKERS, b.s)) return null;
        blocks.push({ ...base, kind: 'sticker', s: b.s });
      } else {
        return null;
      }
    }
    const strokes: Stroke[] = [];
    for (const s of p.strokes) {
      if (!isObj(s) || !only(s, ['pen', 'size', 'p']) || !oneOf(PENS, s.pen) || !num(s.size, 1, 40)) return null;
      if (!Array.isArray(s.p) || s.p.length % 2 !== 0 || s.p.length > PAGE_LIMITS.points * 2) return null;
      if (!s.p.every((v) => num(v, -100, 1500))) return null;
      strokes.push({ pen: s.pen, size: s.size as number, p: (s.p as number[]).map((v) => Math.round(v)) });
    }
    pages.push({ id: p.id.toLowerCase(), paper: p.paper, blocks, strokes });
  }
  return pages;
}

/** Replaces images in pages (for export: Blob → data URL). */
export async function mapImages<T>(pages: Page[], f: (b: Blob) => Promise<T>): Promise<unknown[]> {
  const out: unknown[] = [];
  for (const p of pages) {
    const blocks: unknown[] = [];
    for (const b of p.blocks) blocks.push(b.kind === 'image' ? { ...b, image: await f(b.image) } : b);
    out.push({ ...p, blocks });
  }
  return out;
}
