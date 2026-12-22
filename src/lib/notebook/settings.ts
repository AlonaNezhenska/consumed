/**
 * How each notebook looks: its cover, one page or two, and the paper new pages
 * get. Kept per notebook, and carried in backups and sync with the other things
 * that aren't part of an item (see shared.ts), because older copies of the app
 * skip what they don't know there but would refuse an item with a new field.
 */
import { COVERS, type CoverColor } from './notebookColor';
import { ALIGNS, FONTS, PAPERS, isHex, isPen, type Paper, type TextBlock } from './page';

export type Layout = 'one' | 'two';
export interface NotebookSettings {
  /** When it last changed, so the newest wins between devices. */
  at: number;
  cover?: CoverColor;
  layout?: Layout;
  /** Paper for new pages. Left out: the same as the page before. */
  paper?: Paper;
  bg?: string;
}
export type AllSettings = Record<string, NotebookSettings>;

/** The big notebook with everything in it. Its cover is also the usual one for the others. */
export const EVERYTHING = 'all';
const KEY = 'consumed:notebook-settings';
const MAX = 20_000;
const ID_RE = /^[0-9a-f-]{36}$/i;

const isCover = (v: unknown): v is CoverColor => isHex(v) || (typeof v === 'string' && (COVERS as readonly string[]).includes(v));

export function cleanSettings(raw: unknown, now = Date.now()): AllSettings {
  const out: AllSettings = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw).slice(0, MAX)) {
    if ((id !== EVERYTHING && !ID_RE.test(id)) || !v || typeof v !== 'object') continue;
    const o = v as Record<string, unknown>;
    const s: NotebookSettings = { at: typeof o.at === 'number' && Number.isFinite(o.at) && o.at >= 0 ? Math.min(o.at, now) : 0 };
    if (isCover(o.cover)) s.cover = o.cover;
    if (o.layout === 'one' || o.layout === 'two') s.layout = o.layout;
    if ((PAPERS as readonly unknown[]).includes(o.paper)) s.paper = o.paper as Paper;
    if (isHex(o.bg)) s.bg = o.bg;
    if (Object.keys(s).length > 1) out[id.toLowerCase()] = s;
  }
  return out;
}

/** What was chosen before settings were kept per notebook. Anything chosen since wins (at: 1). */
function fromBefore(): AllSettings {
  const out: Record<string, unknown> = {};
  const cover = localStorage.getItem('consumed:notebook-color');
  if (cover) out[EVERYTHING] = { at: 1, cover };
  const LAYOUT = 'consumed:notebook-layout:';
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i) ?? '';
    if (k.startsWith(LAYOUT)) out[k.slice(LAYOUT.length)] = { at: 1, layout: localStorage.getItem(k) };
  }
  return cleanSettings(out);
}

export function readSettings(): AllSettings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw === null ? fromBefore() : cleanSettings(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function writeSettings(all: AllSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* not remembered */
  }
}

/** One notebook's settings, with the usual cover and layout filled in. */
export function settingsOf(id: string): NotebookSettings & { cover: CoverColor; layout: Layout } {
  const all = readSettings();
  const own = all[id];
  return { at: 0, ...own, cover: own?.cover ?? all[EVERYTHING]?.cover ?? 'red', layout: own?.layout ?? (id === EVERYTHING ? 'two' : 'one') };
}

/** Changes some of a notebook's settings; `undefined` goes back to the usual. */
export function changeSettings(id: string, change: Partial<Omit<NotebookSettings, 'at'>>, now = Date.now()): void {
  const all = readSettings();
  writeSettings(cleanSettings({ ...all, [id]: { ...all[id], ...change, at: now } }, now));
}

/** Everything from both; for the same notebook, the one changed last. */
export function mergeSettings(a: AllSettings, b: AllSettings): AllSettings {
  const out = { ...a };
  for (const [id, s] of Object.entries(b)) if (!out[id] || s.at > out[id].at) out[id] = s;
  return out;
}

// --- The text style last used, for the next text box (this device only) ---

export type TextStyle = Pick<TextBlock, 'font' | 'size' | 'pen' | 'align'>;
const STYLE_KEY = 'consumed:notebook-text';

export function lastTextStyle(): Partial<TextStyle> {
  try {
    const o = JSON.parse(localStorage.getItem(STYLE_KEY) ?? '{}') as Record<string, unknown>;
    return {
      ...((FONTS as readonly unknown[]).includes(o.font) ? { font: o.font as TextStyle['font'] } : {}),
      ...(Number.isInteger(o.size) && (o.size as number) >= 1 && (o.size as number) <= 5 ? { size: o.size as number } : {}),
      ...(isPen(o.pen) ? { pen: o.pen } : {}),
      ...((ALIGNS as readonly unknown[]).includes(o.align) ? { align: o.align as TextStyle['align'] } : {}),
    };
  } catch {
    return {};
  }
}

export function rememberTextStyle({ font, size, pen, align }: TextStyle): void {
  try {
    localStorage.setItem(STYLE_KEY, JSON.stringify({ font, size, pen, align }));
  } catch {
    /* not remembered */
  }
}
