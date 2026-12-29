/**
 * Where your shelf decorations are kept: on this device, as named layouts.
 * Each layout has a theme and, for every shelf, the pieces placed on it.
 */
import { decorById, type ThemeId } from './catalog';
import { GLOW_ANIMATIONS, GLOW_LIMITS, type GlowAnimation, type GlowSettings } from './glow';

/** How light the room is around the shelves. Lamps show best when it's darker. */
export type Room = 'day' | 'evening' | 'night';
export const ROOMS: readonly Room[] = ['day', 'evening', 'night'];

export interface Placed extends GlowSettings {
  uid: string;
  /** Catalogue id. */
  kind: string;
  /** Which board of the shelf it sits on (0 is the top one). */
  row: number;
  /** Position on that board, in % of its width and height (the piece's bottom centre). */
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
  /** Show the photo as pixel art. */
  photoPixel?: boolean;
}

export interface Layout {
  theme: ThemeId;
  /** Per shelf, an optional theme of its own. */
  shelfThemes: Record<string, ThemeId>;
  shelves: Record<string, Placed[]>;
  /** Your own order of things on each shelf (item ids). */
  order: Record<string, string[]>;
  /** "Your own layout": shelves you name, and which thing sits on which. */
  own: OwnShelves;
}

export interface OwnShelf {
  id: string;
  name: string;
}

export interface OwnShelves {
  shelves: OwnShelf[];
  /** item id → shelf id. Anything not listed sits on the first shelf. */
  place: Record<string, string>;
}

export const MAX_OWN_SHELVES = 60;

export interface DecorState {
  active: string;
  layouts: Record<string, Layout>;
  /** Fairy lights twinkle, candles flicker… */
  motion: boolean;
  /** Left out: evening. */
  room?: Room;
}

const KEY = 'consumed:shelf-decor';
export const MAX_PER_SHELF = 40;
const THEME_IDS = ['autumn', 'forest', 'bookstore', 'academia', 'cottage', 'retro', 'christmas', 'minimal', 'fantasy'];

export function emptyLayout(theme: ThemeId = 'bookstore'): Layout {
  return { theme, shelfThemes: {}, shelves: {}, order: {}, own: { shelves: [{ id: 'main', name: 'My shelf' }], place: {} } };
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
    row: Math.round(clamp(o.row, 0, 500, 0)),
    x: clamp(o.x, 0, 100, 50),
    y: clamp(o.y, -20, 100, 90),
    scale: clamp(o.scale, 0.4, 3, 1),
    rot: clamp(o.rot, -180, 180, 0),
    layer: o.layer === 'back' ? 'back' : 'front',
  };
  if (typeof o.color === 'string' && HEX.test(o.color)) out.color = o.color;
  if (typeof o.text === 'string') out.text = o.text.slice(0, 60);
  if (typeof o.photo === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(o.photo) && o.photo.length < 200_000) out.photo = o.photo;
  if (o.photoPixel === true) out.photoPixel = true;
  // Only what you changed is kept; the rest follows the piece's own light.
  if (decorById(o.kind)?.glow) {
    if (o.glowEnabled === false) out.glowEnabled = false;
    if (typeof o.glowColour === 'string' && HEX.test(o.glowColour)) out.glowColour = o.glowColour;
    for (const k of ['glowIntensity', 'glowRadius', 'glowSpeed'] as const) {
      const v = o[k];
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = clamp(v, GLOW_LIMITS[k][0], GLOW_LIMITS[k][1], 1);
    }
    if (o.glowAnimation !== 'own' && GLOW_ANIMATIONS.includes(o.glowAnimation as GlowAnimation)) out.glowAnimation = o.glowAnimation as GlowAnimation;
  }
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
  if (o.order && typeof o.order === 'object') {
    for (const [k, list] of Object.entries(o.order as Record<string, unknown>).slice(0, 500)) {
      if (!Array.isArray(list)) continue;
      const ids = list.filter((x): x is string => typeof x === 'string' && x.length <= 64).slice(0, 5000);
      if (ids.length) out.order[k] = ids;
    }
  }
  if (o.own && typeof o.own === 'object') {
    const own = o.own as Record<string, unknown>;
    const shelves: OwnShelf[] = [];
    for (const sh of Array.isArray(own.shelves) ? own.shelves.slice(0, MAX_OWN_SHELVES) : []) {
      const r = (sh ?? {}) as Record<string, unknown>;
      if (typeof r.id === 'string' && /^[\w-]{1,40}$/.test(r.id) && typeof r.name === 'string' && r.name.trim() && !shelves.some((x) => x.id === r.id)) {
        shelves.push({ id: r.id, name: r.name.trim().slice(0, 60) });
      }
    }
    if (shelves.length) out.own.shelves = shelves;
    if (own.place && typeof own.place === 'object') {
      for (const [item, shelf] of Object.entries(own.place as Record<string, unknown>).slice(0, 20000)) {
        if (item.length <= 64 && typeof shelf === 'string' && out.own.shelves.some((x) => x.id === shelf)) out.own.place[item] = shelf;
      }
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
    return { active, layouts, motion: o.motion !== false, ...(o.room === 'day' || o.room === 'night' ? { room: o.room } : {}) };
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

/**
 * Subgenres stand on their genre's shelf. Anything kept for a shelf that used
 * to be a subgenre's own (decorations, your order, its look) moves along to it;
 * whatever doesn't fit stays where it was, so nothing is lost.
 */
export function moveToMainShelves(s: DecorState, mainOf: (genre: string) => string): DecorState {
  const to = (key: string) => {
    if (!key.startsWith('genre:') || key === 'genre:') return key;
    return `genre:${mainOf(key.slice(6))}`;
  };
  for (const l of Object.values(s.layouts)) {
    for (const [key, list] of Object.entries(l.shelves)) {
      const k = to(key);
      if (k === key) continue;
      const there = (l.shelves[k] ??= []);
      const fits = Math.max(0, MAX_PER_SHELF - there.length);
      there.push(...list.slice(0, fits));
      const rest = list.slice(fits);
      if (rest.length) l.shelves[key] = rest;
      else delete l.shelves[key];
    }
    for (const [key, ids] of Object.entries(l.order)) {
      const k = to(key);
      if (k === key) continue;
      l.order[k] = [...new Set([...(l.order[k] ?? []), ...ids])];
      delete l.order[key];
    }
    for (const [key, theme] of Object.entries(l.shelfThemes)) {
      const k = to(key);
      if (k === key || l.shelfThemes[k]) continue;
      l.shelfThemes[k] = theme;
      delete l.shelfThemes[key];
    }
  }
  return s;
}

const AT_KEY = 'consumed:shelf-decor-at';

/** When the decorations last changed here: 0 for never, 1 for some time before this was noted. */
export function decorAt(): number {
  try {
    const at = Number(localStorage.getItem(AT_KEY));
    if (Number.isFinite(at) && at > 0) return at;
    const raw = localStorage.getItem(KEY);
    return raw && raw !== JSON.stringify(defaultState()) ? 1 : 0;
  } catch {
    return 0;
  }
}

export function setDecorAt(at: number): void {
  try {
    localStorage.setItem(AT_KEY, String(at));
  } catch {
    /* not remembered */
  }
}

/** Said when decorations arrive from another device, so an open shelf shows them. */
export const DECOR_ARRIVED = 'consumed:decor-arrived';
/** Said when you change them here, so they're sent online. */
export const DECOR_CHANGED = 'consumed:decor-changed';
const tell = (name: string) => void globalThis.window?.dispatchEvent(new Event(name));
export const tellDecorChanged = () => tell(DECOR_ARRIVED);

/** Returns false when the device has no room left (big photos). */
export function saveDecor(s: DecorState): boolean {
  try {
    const next = JSON.stringify(s);
    const before = localStorage.getItem(KEY);
    if (next === before) return true;
    localStorage.setItem(KEY, next);
    // Opening an undecorated shelf saves the plain one: that's no change of yours.
    if (before !== null || next !== JSON.stringify(defaultState())) {
      setDecorAt(Date.now());
      tell(DECOR_CHANGED);
    }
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
export function makePiece(kind: string, at?: { x: number; y: number; row?: number }): Placed | null {
  const def = decorById(kind);
  if (!def) return null;
  const p: Placed = {
    uid: newUid(),
    kind,
    row: at?.row ?? 0,
    x: at?.x ?? 50,
    y: at?.y ?? (def.hangs ? 12 : 96),
    scale: 1,
    rot: 0,
    layer: 'front',
  };
  if (def.colors) p.color = def.colors[0];
  if (def.text) p.text = def.text;
  if (def.photo) p.photoPixel = true;
  return cleanPlaced(p);
}

/** The layout in use, created if it is missing. */
export function current(s: DecorState): Layout {
  // Read back from the state, not the new object itself: only the state is watched for changes.
  s.layouts[s.active] ??= emptyLayout();
  return s.layouts[s.active]!;
}

export function addPiece(s: DecorState, shelf: string, piece: Placed): boolean {
  const l = current(s);
  l.shelves[shelf] ??= [];
  const list = l.shelves[shelf]!;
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

/** Your order for a shelf: things you placed keep their spot; anything new comes first, newest first. */
export function applyOrder<T extends { id: string }>(list: T[], order: string[] | undefined): T[] {
  if (!order?.length) return list;
  const pos = new Map(order.map((id, i) => [id, i]));
  const fresh = list.filter((i) => !pos.has(i.id));
  const placed = list.filter((i) => pos.has(i.id)).sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
  return [...fresh, ...placed];
}

/** Moves one thing to a new position on a shelf, keeping everything else in order. */
export function moveInOrder(s: DecorState, shelf: string, ids: string[], id: string, to: number): void {
  const list = ids.filter((x) => x !== id);
  list.splice(Math.max(0, Math.min(list.length, to)), 0, id);
  current(s).order[shelf] = list;
}

export function addOwnShelf(s: DecorState, name: string): OwnShelf | null {
  const own = current(s).own;
  const nm = name.trim().slice(0, 60);
  if (!nm || own.shelves.length >= MAX_OWN_SHELVES) return null;
  const shelf = { id: newUid(), name: nm };
  own.shelves.push(shelf);
  return shelf;
}

export function renameOwnShelf(s: DecorState, id: string, name: string): void {
  const sh = current(s).own.shelves.find((x) => x.id === id);
  const nm = name.trim().slice(0, 60);
  if (sh && nm) sh.name = nm;
}

/** Removes a shelf; what stood on it goes back to the first shelf. */
export function removeOwnShelf(s: DecorState, id: string): void {
  const own = current(s).own;
  if (own.shelves.length <= 1) return;
  own.shelves = own.shelves.filter((x) => x.id !== id);
  for (const [item, shelf] of Object.entries(own.place)) if (shelf === id) delete own.place[item];
}

/** Moves a shelf up or down the wall. */
export function moveOwnShelf(s: DecorState, id: string, by: -1 | 1): void {
  const list = current(s).own.shelves;
  const i = list.findIndex((x) => x.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];
}

/** Which of your shelves an item sits on. */
export function ownShelfOf(own: OwnShelves, itemId: string): string {
  const id = own.place[itemId];
  return id && own.shelves.some((x) => x.id === id) ? id : own.shelves[0]!.id;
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
