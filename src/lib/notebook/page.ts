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
/** A named pen, or any colour as #rrggbb. */
export type Pen = (typeof PENS)[number] | `#${string}`;

const HEX_RE = /^#[0-9a-f]{6}$/i;
export const isHex = (v: unknown): v is `#${string}` => typeof v === 'string' && HEX_RE.test(v);
/** CSS colour for a pen: its palette variable, or the custom colour itself. */
export const penColor = (pen: Pen) => (isHex(pen) ? pen : `var(--pen-${pen})`);
const PEN_HEX: Record<string, string> = { ink: '#2b2620', red: '#9e2a2b', olive: '#5f6b2a', navy: '#2c3e6b', rose: '#b0466f', gold: '#8a6a14' };
/** The pen's colour itself, for controls outside the page. */
export const penHex = (pen: Pen): string => (isHex(pen) ? pen : PEN_HEX[pen] ?? '#2b2620');
export const isPen = (v: unknown): v is Pen => isHex(v) || (typeof v === 'string' && (PENS as readonly string[]).includes(v));
export const PEN_LABELS: Record<Pen, string> = {
  ink: 'Black ink', red: 'Red', olive: 'Olive', navy: 'Navy', rose: 'Rose', gold: 'Gold',
};

export const FONTS = ['hand', 'script', 'serif', 'type', 'sans'] as const;
export type Font = (typeof FONTS)[number];
export const FONT_LABELS: Record<Font, string> = { hand: 'Handwriting', script: 'Script', serif: 'Book', type: 'Typewriter', sans: 'Clean' };

export const ALIGNS = ['left', 'center', 'right'] as const;
export type Align = (typeof ALIGNS)[number];

/** Paper colours to pick from; any other colour works too. */
export const PAPER_COLORS = [
  { hex: '#fbf7ee', label: 'Cream' },
  { hex: '#ffffff', label: 'White' },
  { hex: '#fbe4ea', label: 'Blush' },
  { hex: '#e3f1e6', label: 'Mint' },
  { hex: '#e2ecf8', label: 'Sky' },
  { hex: '#ece4f7', label: 'Lavender' },
  { hex: '#d9c29e', label: 'Kraft' },
  { hex: '#26232a', label: 'Midnight' },
] as const;

/** Sticky-note backgrounds for text boxes. */
export const NOTE_COLORS = [
  { hex: '#fff2a8', label: 'Yellow note' },
  { hex: '#ffd6e0', label: 'Pink note' },
  { hex: '#d4f0dc', label: 'Green note' },
  { hex: '#d6e6ff', label: 'Blue note' },
  { hex: '#ffffff', label: 'White card' },
] as const;

export const PAPERS = ['plain', 'grid', 'dots', 'lines'] as const;
export type Paper = (typeof PAPERS)[number];
export const PAPER_LABELS: Record<Paper, string> = { plain: 'Plain', grid: 'Grid', dots: 'Dots', lines: 'Lines' };

/** Stickers are emoji drawn large: no image files, nothing fetched. */
export const STICKERS = [
  '★', '♥', '✿', '☕', '📖', '🎬', '🌙', '✨', '🍒', '🌷', '🎀', '📌', '☁️', '🍂', '🫖', '🕯️',
  '🦋', '🌸', '🍓', '🐈', '🗝️', '🖤', '💌', '🪐', '🌊', '🔥', '🎧', '📺', '🧸', '🌹', '⚔️', '👑',
  '🍷', '🥀', '💫', '🌿', '🍄', '🐉', '🎭', '💀',
] as const;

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
  align?: Align;
  /** Sticky-note background, #rrggbb. */
  note?: string;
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
  /** Paper colour, #rrggbb; cream when absent. */
  bg?: string;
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
  return { id: uuid(), paper: 'grid', blocks, strokes: [] };
}

/**
 * Nothing of your own is on the page yet: no drawing, and nothing but empty
 * text boxes and what a first page starts with (title, author, cover), untouched.
 */
export function isUnused(page: Page, item: { title: string; creator?: string; cover?: Blob }): boolean {
  if (page.strokes.length) return false;
  const look = ({ id: _id, ...b }: Block) => JSON.stringify(Object.entries({ ...b, ...(b.kind === 'image' ? { image: b.image.size } : {}) }).sort(([a], [c]) => (a < c ? -1 : 1)));
  const start = new Set(firstPage(item).blocks.map(look));
  return page.blocks.every((b) => (b.kind === 'text' && !b.runs.some((r) => r.t.trim())) || start.has(look(b)));
}

/** Nothing at all on the page: no drawing, photo or sticker, and no words. */
export const isEmptyPage = (p: Page): boolean => !p.strokes.length && p.blocks.every((b) => b.kind === 'text' && !plainText(b.runs).trim());

export function blankPage(paper: Paper = 'dots', bg?: string): Page {
  return { id: uuid(), paper, ...(bg ? { bg } : {}), blocks: [], strokes: [] };
}

/** The same page again, as a page of its own. */
export function duplicatePage(p: Page): Page {
  return {
    ...p, id: uuid(),
    blocks: p.blocks.map((b) => (b.kind === 'text' ? { ...b, id: uuid(), runs: b.runs.map((r) => ({ ...r })) } : { ...b, id: uuid() })),
    strokes: p.strokes.map((s) => ({ ...s, p: [...s.p] })),
  };
}

/** Everything written on a page, one line per text box, top to bottom. */
export function pageText(p: Page): string {
  return p.blocks
    .filter((b): b is TextBlock => b.kind === 'text')
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((b) => plainText(b.runs).trim())
    .filter(Boolean)
    .join('\n');
}

/** A text box where the page was tapped, wide enough to write in and inside the page. */
export function textAt(x: number, y: number, z: number, style: Partial<TextBlock> = {}): TextBlock {
  const left = Math.round(Math.min(62, Math.max(3, x)) * 10) / 10;
  return newText({ ...style, x: left, y: Math.round(Math.min(93, Math.max(2, y - 2.5)) * 10) / 10, w: Math.round((96 - left) * 10) / 10, z });
}

/** A photo put in as a whole page, whatever its tilt. */
const fillsPage = (b: ImageBlock, tall: number): boolean => b.frame === 'plain' && b.y === 0 && (b.w >= 99 || Math.abs(b.w * tall * 0.75 - 100) < 1);

const tenth = (v: number) => Math.round(v * 10) / 10;

/** Where a photo is after a quarter turn around its middle. `tall` is its height / width before. */
export function quarterTurn(b: { x: number; y: number; w: number }, tall: number): { x: number; y: number; w: number } {
  const w = Math.min(150, Math.max(6, b.w * tall));
  const inside = (v: number) => Math.min(150, Math.max(-50, tenth(v)));
  return { x: inside(b.x + (b.w - w) / 2), y: inside(b.y + (b.w * tall * 0.75 - (w / tall) * 0.75) / 2), w: tenth(w) };
}

/** Straightens a photo and turns it by quarters. A photo that filled the page fills it again. */
export function turnedPhoto(b: ImageBlock, image: Blob, quarters: number, tall: number): ImageBlock {
  const now = quarters % 2 ? 1 / tall : tall;
  if (fillsPage(b, tall)) {
    const { x, w } = photoPage(image, now).blocks[0]!;
    return { ...b, image, x, y: 0, w, r: 0 };
  }
  return { ...b, ...(quarters % 2 ? quarterTurn(b, tall) : {}), image, r: 0 };
}

/** The two halves of one photo on facing pages: the same height, meeting at the fold. */
export function facing(left: { image: Blob; tall: number }, right: { image: Blob; tall: number }): [ImageBlock, ImageBlock] {
  // % of the page's height, as tall as fits both pages.
  const h = Math.min(100, 75 * left.tall, 75 * right.tall);
  const at = { y: (100 - h) / 2, r: 0, z: 0, frame: 'plain' } as const;
  const wide = (tall: number) => Math.min(100, Math.max(2, h / (0.75 * tall)));
  const w = wide(left.tall);
  return [newImage(left.image, { ...at, x: 100 - w, w }), newImage(right.image, { ...at, x: 0, w: wide(right.tall) })];
}

/**
 * Where a cropped photo goes, so what's left of it stays where it was.
 * `part` is the crop as shares of the old photo; `tall` is the old height / width.
 * A photo that filled the page fills it again.
 */
export function placeCropped(b: ImageBlock, image: Blob, part: { x: number; y: number; w: number; h: number }, tall: number): ImageBlock {
  const now = (tall * part.h) / part.w;
  if (b.r === 0 && fillsPage(b, tall)) {
    const { x, w } = photoPage(image, now).blocks[0]!;
    return { ...b, image, x, w };
  }
  return { ...b, image, x: tenth(b.x + b.w * part.x), y: tenth(b.y + b.w * tall * 0.75 * part.y), w: tenth(Math.max(6, b.w * part.w)) };
}

/** True for dark paper, where light ink reads better. */
export function isDarkPaper(bg: string | undefined): boolean {
  if (!isHex(bg)) return false;
  const n = parseInt(bg.slice(1), 16);
  const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return lum < 110;
}

/**
 * Groups pages into two-page spreads for reading. Each book starts on a
 * left page; a book with an odd number of pages ends with a blank right page.
 */
export function spreadsOf<T>(groups: T[][]): (T | null)[][] {
  const out: (T | null)[][] = [];
  for (const g of groups) for (let i = 0; i < g.length; i += 2) out.push([g[i]!, g[i + 1] ?? null]);
  return out;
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
    if (!isObj(p) || !only(p, ['id', 'paper', 'bg', 'blocks', 'strokes'])) return null;
    if (typeof p.id !== 'string' || !ID_RE.test(p.id) || !oneOf(PAPERS, p.paper)) return null;
    if (p.bg !== undefined && !isHex(p.bg)) return null;
    if (!Array.isArray(p.blocks) || p.blocks.length > PAGE_LIMITS.blocks) return null;
    if (!Array.isArray(p.strokes) || p.strokes.length > PAGE_LIMITS.strokes) return null;
    const blocks: Block[] = [];
    for (const b of p.blocks) {
      if (!isObj(b) || typeof b.id !== 'string' || !ID_RE.test(b.id)) return null;
      if (!num(b.x, -50, 150) || !num(b.y, -50, 150) || !num(b.w, 2, 150) || !num(b.r, -45, 45) || !num(b.z, 0, 10_000)) return null;
      const base = { id: b.id.toLowerCase(), x: b.x as number, y: b.y as number, w: b.w as number, r: b.r as number, z: b.z as number };
      if (b.kind === 'text') {
        if (!only(b, ['id', 'kind', 'x', 'y', 'w', 'r', 'z', 'runs', 'font', 'size', 'pen', 'align', 'note'])) return null;
        if (!oneOf(FONTS, b.font) || !isPen(b.pen) || !num(b.size, 1, 5) || !Number.isInteger(b.size)) return null;
        if ((b.align !== undefined && !oneOf(ALIGNS, b.align)) || (b.note !== undefined && !isHex(b.note))) return null;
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
        blocks.push({
          ...base, kind: 'text', runs: normalize(runs), font: b.font, size: b.size as number, pen: b.pen,
          ...(b.align ? { align: b.align } : {}), ...(b.note ? { note: b.note as string } : {}),
        });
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
      if (!isObj(s) || !only(s, ['pen', 'size', 'p']) || !isPen(s.pen) || !num(s.size, 1, 40)) return null;
      if (!Array.isArray(s.p) || s.p.length % 2 !== 0 || s.p.length > PAGE_LIMITS.points * 2) return null;
      if (!s.p.every((v) => num(v, -100, 1500))) return null;
      strokes.push({ pen: s.pen, size: s.size as number, p: (s.p as number[]).map((v) => Math.round(v)) });
    }
    pages.push({ id: p.id.toLowerCase(), paper: p.paper, ...(p.bg ? { bg: p.bg as string } : {}), blocks, strokes });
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

// --- Pages from photos of a paper notebook --------------------------------

/**
 * A page that is a photo of a real one, edge to edge, with room to write on top.
 * A photo taller than the page (`tall` = height / width) is narrowed so all of it shows.
 */
export function photoPage(image: Blob, tall = 4 / 3): Page {
  const w = Math.min(100, Math.round((400 / 3 / tall) * 100) / 100);
  return { id: uuid(), paper: 'plain', blocks: [newImage(image, { x: (100 - w) / 2, y: 0, w, r: 0, z: 0, frame: 'plain' })], strokes: [] };
}

/** One piece of what was read from a photo, in reading order. */
export interface ReadPiece {
  kind: 'heading' | 'text' | 'quote';
  text: string;
}

/** How many lines a text takes when it wraps between words. */
function wrapped(line: string, perLine: number): number {
  let lines = 1;
  let used = 0;
  for (const word of line.split(' ')) {
    if (used && used + 1 + word.length > perLine) {
      lines += 1;
      used = 0;
    }
    used += (used ? 1 : 0) + word.length;
    while (used > perLine) {
      lines += 1;
      used -= perLine;
    }
  }
  return lines;
}

/** How tall a piece stands, in % of the page, written across 84% of its width. */
function heightOf(p: ReadPiece): number {
  const [perLine, lineH] = p.kind === 'heading' ? [19, 6.5] : [42, 3.45];
  const lines = p.text.split('\n').reduce((n, l) => n + wrapped(l, perLine), 0);
  return lines * lineH + 3;
}

/**
 * The pieces as text boxes, one under another, on as many pages as they need.
 * Headings are large script, quotes are marked as quotes, the rest is handwriting.
 */
export function textPages(pieces: readonly ReadPiece[], paper: Paper = 'lines', bg?: string): Page[] {
  const pages: Page[] = [];
  let blocks: Block[] = [];
  let y = 6;
  const flush = () => {
    if (blocks.length) pages.push({ id: uuid(), paper, ...(bg ? { bg } : {}), blocks, strokes: [] });
    blocks = [];
    y = 6;
  };
  for (const p of pieces) {
    const text = p.text.trim().slice(0, PAGE_LIMITS.text);
    if (!text) continue;
    const h = heightOf({ ...p, text });
    if (y + h > 96 && blocks.length) flush();
    if (blocks.length >= PAGE_LIMITS.blocks) flush();
    blocks.push(
      newText({
        x: 8, y, w: 84, z: blocks.length + 1,
        ...(p.kind === 'heading' ? { font: 'script' as const, size: 4 } : { font: 'hand' as const, size: 2 }),
        runs: [{ t: text, ...(p.kind === 'quote' ? { q: true as const } : {}) }],
      }),
    );
    y += h;
  }
  flush();
  return pages;
}

const READ_KINDS = ['heading', 'text', 'quote'] as const;

/**
 * Reads the AI's answer about a photographed page. Anything that isn't a
 * list of pieces with known kinds and plain text is dropped.
 */
export function parseRead(answer: string): ReadPiece[] {
  const start = answer.indexOf('{');
  const end = answer.lastIndexOf('}');
  if (start < 0 || end <= start) return [];
  let data: unknown;
  try {
    data = JSON.parse(answer.slice(start, end + 1));
  } catch {
    return [];
  }
  const list = isObj(data) && Array.isArray(data.pieces) ? data.pieces : [];
  const out: ReadPiece[] = [];
  let total = 0;
  for (const p of list.slice(0, 60)) {
    if (!isObj(p) || typeof p.text !== 'string') continue;
    let kind = oneOf(READ_KINDS, p.kind) ? p.kind : 'text';
    let text = p.text.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').trim().slice(0, 4000);
    // A whole sentence is not a heading, and a piece that is all in quotation marks is a quote.
    if (kind === 'heading' && text.length > 60) kind = 'text';
    if (kind === 'text' && /^[«“„"][^«»“”„"]+[»”“"][.,]?$/.test(text)) kind = 'quote';
    // A quote is shown with its own marks, so the ones copied from the page go.
    if (kind === 'quote') text = text.replace(/^[«“„"'‘]+\s*|\s*[»”“"'’]+[.,]?$/g, '');
    if (!text || total + text.length > PAGE_LIMITS.text) continue;
    total += text.length;
    out.push({ kind, text });
  }
  return out;
}

/** The question asked about a photographed page. Only the photo goes with it. */
export const READ_PROMPT = [
  'Read the handwriting on this notebook page.',
  'Write down every word exactly as written, in its own language. Do not translate, correct or summarise.',
  'Go in reading order. Make a new piece for each heading, each paragraph, each whole list, and each quotation. A heading is a short title; a sentence is text. A quote is only what stands in quotation marks on the page; keep the marks.',
  'Join the lines of a paragraph into one; keep line breaks only between list items. Write [?] for a word you cannot read. Leave out crossed-out words, drawings and decorations; write an arrow between words as →.',
  'Reply with JSON only, like {"pieces": [{"kind": "heading", "text": "..."}, {"kind": "text", "text": "..."}, {"kind": "quote", "text": "..."}]}.',
  'If there is no writing, reply {"pieces": []}.',
].join('\n');
