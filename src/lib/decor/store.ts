/**
 * Where your shelf decorations are kept: on this device, as named layouts.
 * Each layout has a theme and, for every shelf, the pieces placed on it.
 */
import { decorById, type ThemeId } from './catalog';

export interface Placed {
  uid: string;
  /** Catalogue id. */
  kind: string;
  /** Position on the shelf, in % of its width and height (the piece's bottom centre). */
  x: number;
  y: number;
  scale: number;
  /** Degrees. */
  rot: number;
  /** In front of or behind your media. */
  layer: 'front' | 'back';
  color?: string;
  text?: string;
  /** A small photo of yours (data URL). */
  photo?: string;
}

export interface Layout {
  theme: ThemeId;
  /** Per shelf, an optional theme of its own. */
  shelfThemes: Record<string, ThemeId>;
  shelves: Record<string, Placed[]>;
}

export interface DecorState {
  active: string;
  layouts: Record<string, Layout>;
  /** Fairy lights twinkle, candles flicker… */
  motion: boolean;
}

const KEY = 'consumed:shelf-decor';
export const MAX_PER_SHELF = 40;
const THEME_IDS = ['autumn', 'forest', 'bookstore', 'academia', 'cottage', 'retro', 'christmas', 'minimal', 'fantasy'];

export function emptyLayout(theme: ThemeId = 'bookstore'): Layout {
  return { theme, shelfThemes: {}, shelves: {} };
}

export function defaultState(): DecorState {
  return { active: 'My shelves', layouts: { 'My shelves': emptyLayout() }, motion: true };
}

const clamp = (n: unknown, lo: number, hi: number, d: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
const isTheme = (t: unknown): t is ThemeId => typeof t === 'string' && THEME_IDS.includes(t);
const HEX = /^#[0-9a-f]{6}$/i;

/** Saved data is checked piece by piece: anything odd is dropped, not trusted. */
export function cleanPlaced(p: unknown): Placed | null {
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  if (typeof o.kind !== 'string' || !decorById(o.kind)) return null;
  const out: Placed = {
    uid: typeof o.uid === 'string' && o.uid.length <= 40 ? o.uid : newUid(),
    kind: o.kind,
    x: clamp(o.x, 0, 100, 50),
    y: clamp(o.y, -20, 100, 90),
    scale: clamp(o.scale, 0.4, 3, 1),
    rot: clamp(o.rot, -180, 180, 0),
    layer: o.layer === 'back' ? 'back' : 'front',
  };
  if (typeof o.color === 'string' && HEX.test(o.color)) out.color = o.color;
  if (typeof o.text === 'string') out.text = o.text.slice(0, 60);
  if (typeof o.photo === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(o.photo) && o.photo.length < 200_000) out.photo = o.photo;
  return out;
}

function cleanLayout(l: unknown): Layout {
  const out = emptyLayout();
  if (!l || typeof l !== 'object') return out;
  const o = l as Record<string, unknown>;
  if (isTheme(o.theme)) out.theme = o.theme;
  if (o.shelfThemes && typeof o.shelfThemes === 'object') {
    for (const [k, v] of Object.entries(o.shelfThemes as Record<string, unknown>)) if (isTheme(v)) out.shelfThemes[k] = v;
  }
  if (o.shelves && typeof o.shelves === 'object') {
    for (const [k, list] of Object.entries(o.shelves as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      const pieces = list.map(cleanPlaced).filter((p): p is Placed => p !== null).slice(0, MAX_PER_SHELF);
      if (pieces.length) out.shelves[k] = pieces;
    }
  }
  return out;
}

export function parseState(raw: string | null): DecorState {
  if (!raw) return defaultState();
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const layouts: Record<string, Layout> = {};
    if (o.layouts && typeof o.layouts === 'object') {
      for (const [name, l] of Object.entries(o.layouts as Record<string, unknown>).slice(0, 12)) {
        if (name && name.length <= 40) layouts[name] = cleanLayout(l);
      }
    }
    if (Object.keys(layouts).length === 0) return defaultState();
    const active = typeof o.active === 'string' && layouts[o.active] ? o.active : Object.keys(layouts)[0]!;
    return { active, layouts, motion: o.motion !== false };
  } catch {
    return defaultState();
  }
}

export function loadDecor(): DecorState {
  try {
    return parseState(localStorage.getItem(KEY));
  } catch {
    return defaultState();
  }
}

/** Returns false when the device has no room left (big photos). */
export function saveDecor(s: DecorState): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

let n = 0;
export function newUid(): string {
  n = (n + 1) % 1e6;
  return `d${Date.now().toString(36)}${n.toString(36)}`;
}

/** A new piece for a shelf, at a spot (defaults: standing on the board, or hanging from the top). */
export function makePiece(kind: string, at?: { x: number; y: number }): Placed | null {
  const def = decorById(kind);
  if (!def) return null;
  const p: Placed = {
    uid: newUid(),
    kind,
    x: at?.x ?? 50,
    y: at?.y ?? (def.hangs ? 12 : 96),
    scale: 1,
    rot: 0,
    layer: 'front',
  };
  if (def.colors) p.color = def.colors[0];
  if (def.text) p.text = def.text;
  return cleanPlaced(p);
}

/** The layout in use, created if it is missing. */
export function current(s: DecorState): Layout {
  return (s.layouts[s.active] ??= emptyLayout());
}

export function addPiece(s: DecorState, shelf: string, piece: Placed): boolean {
  const l = current(s);
  const list = (l.shelves[shelf] ??= []);
  if (list.length >= MAX_PER_SHELF) return false;
  list.push(piece);
  return true;
}

export function updatePiece(s: DecorState, shelf: string, uid: string, patch: Partial<Placed>): void {
  const list = current(s).shelves[shelf];
  const i = list?.findIndex((p) => p.uid === uid) ?? -1;
  if (!list || i < 0) return;
  const next = cleanPlaced({ ...list[i], ...patch, uid });
  if (next) list[i] = next;
}

export function removePiece(s: DecorState, shelf: string, uid: string): void {
  const l = current(s);
  const list = l.shelves[shelf];
  if (!list) return;
  l.shelves[shelf] = list.filter((p) => p.uid !== uid);
  if (l.shelves[shelf]!.length === 0) delete l.shelves[shelf];
}

/** Keeps the current shelves under a new name and switches to it. */
export function saveLayoutAs(s: DecorState, name: string): string | null {
  const nm = name.trim().slice(0, 40);
  if (!nm || Object.keys(s.layouts).length >= 12) return null;
  s.layouts[nm] = JSON.parse(JSON.stringify(current(s))) as Layout;
  s.active = nm;
  return nm;
}

export function deleteLayout(s: DecorState, name: string): void {
  if (Object.keys(s.layouts).length <= 1) return;
  delete s.layouts[name];
  if (s.active === name) s.active = Object.keys(s.layouts)[0]!;
}
