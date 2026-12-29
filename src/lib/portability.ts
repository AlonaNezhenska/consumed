/**
 * Export and import. An imported file is untrusted input: it is size-
 * limited, parsed strictly, and every item goes through the same
 * validation as the add form. Nothing is saved here; the caller shows a
 * preview and saves only after the user confirms.
 */
import { cleanShared, isEmptyShared, readShared, type Shared } from './shared';
import { SCHEMA_VERSION, isRenameOf, isValidDate, newId, today, validateItem, type Item } from './model';
import { mapImages, validatePages } from './notebook/page';
import { fold } from './library';
import { readCsv } from './csv';
import { MAX_GROUPS, MAX_GROUP_NAME, cleanGroup, groupIndex, realias, type Group } from './groups';

// Covers are included, at roughly 50 KB each, so 100 MB fits about 2,000 of them.
export const MAX_IMPORT_BYTES = 100 * 1024 * 1024;
const MAX_COVER_CHARS = Math.ceil((2 * 1024 * 1024 * 4) / 3) + 40;
const COVER_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
export const MAX_IMPORT_ITEMS = 20_000;

/** Fields an exported item may have. Anything else makes the item invalid. */
const ALLOWED_KEYS = new Set([
  'id', 'type', 'title', 'creator', 'status', 'dateFinished',
  'rating', 'note', 'tags', 'createdAt', 'updatedAt',
  'genre', 'audiobook', 'animated', 'pages', 'words', 'minutes', 'episodes', 'notebook', 'cover', 'meta', 'links', 'moods', 'seasons',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ExportFile {
  app: 'consumed';
  schemaVersion: number;
  exportedAt: string;
  items: (Omit<Item, 'cover' | 'deletedAt' | 'notebook'> & { cover?: string; notebook?: unknown[] })[];
  /** Groups on the shelf (since schema 3). */
  groups?: (Omit<Group, 'cover'> & { cover?: string })[];
  /** Your own genres and universe names. Older copies of the app ignore it. */
  shared?: Shared;
}

/** Groups as stored in a file, covers as data URLs. */
export async function groupsToFile(groups: readonly Group[], keepDeleted: boolean): Promise<NonNullable<ExportFile['groups']>> {
  const out: NonNullable<ExportFile['groups']> = [];
  for (const g of groups) {
    if (g.deletedAt && !keepDeleted) continue;
    const { cover, ...rest } = g;
    out.push(cover ? { ...rest, cover: await blobToDataUrl(cover) } : { ...rest });
  }
  return out;
}

/** Groups from a file, each checked; anything odd is left out. */
export function groupsFromFile(raw: unknown, now = Date.now()): Group[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_GROUPS).map((g) => cleanGroup(g, dataUrlToBlob, now)).filter((g): g is Group => !!g);
}

/** Active items only, without covers (see toExportWithCovers). */
export function toExport(items: Item[], now = new Date()): ExportFile {
  return {
    app: 'consumed',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    items: items
      .filter((i) => i.deletedAt === undefined)
      .map(({ cover: _c, deletedAt: _d, notebook: _n, ...rest }) => rest),
  };
}

/**
 * Like toExport, with covers and notebook pages, images as base64 data
 * URLs, so the file is a full backup.
 */
export async function toExportWithCovers(items: Item[], now = new Date(), groups: readonly Group[] = []): Promise<ExportFile> {
  const out = toExport(items, now);
  const shared = readShared();
  if (!isEmptyShared(shared)) out.shared = shared;
  if (groups.some((g) => !g.deletedAt)) out.groups = await groupsToFile(groups, false);
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const entry of out.items) {
    const cover = byId.get(entry.id)?.cover;
    if (cover) entry.cover = await blobToDataUrl(cover);
    const notebook = byId.get(entry.id)?.notebook;
    if (notebook?.length) entry.notebook = await mapImages(notebook, blobToDataUrl);
  }
  return out;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(bin)}`;
}

/** A checked data URL → image Blob, or null if it isn't a small JPEG/PNG/WebP. */
export function dataUrlToBlob(v: unknown): Blob | null {
  if (typeof v !== 'string' || v.length > MAX_COVER_CHARS) return null;
  const m = COVER_RE.exec(v);
  if (!m) return null;
  try {
    const bin = atob(m[2]!);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.length ? new Blob([bytes], { type: `image/${m[1]}` }) : null;
  } catch {
    return null;
  }
}

const CSV_COLUMNS = [
  'type', 'title', 'creator', 'status', 'dateFinished', 'rating', 'genre', 'tags',
  'audiobook', 'animated', 'pages', 'words', 'minutes', 'episodes', 'note', 'collection',
] as const;

/**
 * One CSV cell. Cells starting with = + - @ (or tab / carriage return) are
 * run as formulas by Excel and Sheets, so they get a leading apostrophe.
 */
export function csvCell(value: unknown): string {
  let s = value === undefined || value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(items: Item[], groups: readonly Group[] = []): string {
  const inGroup = groupIndex(groups);
  const rows = items
    .filter((i) => i.deletedAt === undefined)
    .map((i) => CSV_COLUMNS.map((c) => csvCell(c === 'collection' ? inGroup.get(i.id)?.name : c === 'tags' ? i.tags.join(', ') : c === 'audiobook' || c === 'animated' ? (i[c] ? 'yes' : '') : i[c])).join(','));
  // Byte-order mark so Excel reads accents correctly.
  return '﻿' + [CSV_COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}

export function exportFileName(ext: 'json' | 'csv', now = new Date()): string {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `consumed-${d}.${ext}`;
}

export type ImportItem = Omit<Item, 'deletedAt'>;

export type ImportPreview =
  | { ok: false; message: string }
  | { ok: true; fresh: ImportItem[]; duplicates: number; invalid: number; groups: Group[]; fills: Fill[]; changes: Change[]; moves: Move[]; shared?: Shared };

/** Details a file has for something already in your library where yours is empty. */
export interface Fill {
  id: string;
  patch: Partial<Pick<Item, FillKey | 'title'>>;
}

/** What a file may replace on things you already have, if you say so. */
export const CHANGE_KEYS = ['genre', 'creator', 'status', 'dateFinished', 'rating', 'pages', 'words', 'minutes', 'episodes', 'note'] as const;
export type ChangeKey = (typeof CHANGE_KEYS)[number];

/** One detail that's different in the file. Nothing happens to it unless you choose to take it. */
export interface Change {
  id: string;
  title: string;
  key: ChangeKey;
  from?: string | number;
  to: string | number;
}

/** A spreadsheet row that names a collection its thing isn't in yet. */
export interface Move {
  id: string;
  title: string;
  from?: string;
  /** Empty: out of its collection. */
  to: string;
  /** New from this file, so there's nothing of yours to change. */
  fresh: boolean;
}

type FillKey = 'words' | 'pages' | 'minutes' | 'episodes' | 'genre' | 'creator' | 'cover' | 'animated' | 'notebook';
const FILL_KEYS: FillKey[] = ['words', 'pages', 'minutes', 'episodes', 'genre', 'creator', 'cover', 'animated', 'notebook'];

const dupKey = (i: { type: string; title: string; dateFinished: string }) =>
  `${i.type}|${fold(i.title)}|${i.dateFinished}`;

/**
 * Reads an export file and works out what importing it would do.
 * Messages are fixed strings; nothing from the file is echoed back.
 */
export function previewImport(text: string, existing: Item[], now = Date.now(), stacks: readonly Group[] = []): ImportPreview {
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, message: 'That file is too big to import (100 MB at most).' };

  let data: unknown;
  let csv = false;
  try {
    data = JSON.parse(text);
  } catch {
    const rows = readCsv(text);
    if (!rows) return { ok: false, message: "That file isn't a consumed export." };
    // Saved in an old encoding, every accent and Cyrillic letter is lost.
    if (text.includes('\uFFFD')) return { ok: false, message: 'Some letters in that spreadsheet are damaged. Save it again as “CSV UTF-8”, then import it.' };
    csv = true;
    data = { app: 'consumed', schemaVersion: SCHEMA_VERSION, items: rows };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { ok: false, message: "That file isn't a consumed export." };
  }
  const file = data as Record<string, unknown>;
  if (file.app !== 'consumed' || !Array.isArray(file.items)) {
    return { ok: false, message: "That file isn't a consumed export." };
  }
  if (typeof file.schemaVersion !== 'number' || file.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, message: 'That file is from a newer version of consumed. Update the app first.' };
  }
  if (file.items.length > MAX_IMPORT_ITEMS) {
    return { ok: false, message: 'That file has too many items to import at once.' };
  }

  const ids = new Set(existing.map((i) => i.id));
  const keys = new Set(existing.filter((i) => i.deletedAt === undefined).map(dupKey));
  const byId = new Map(existing.map((i) => [i.id, i]));
  const byKey = new Map(existing.filter((i) => i.deletedAt === undefined).map((i) => [dupKey(i), i]));
  const fills: Fill[] = [];
  const changes: Change[] = [];
  const moves: Move[] = [];
  const inGroup = groupIndex(stacks);
  const compared = new Set<string>();
  /** Things that are here under another id, so the file's collections still find them. */
  const aliases = new Map<string, string>();
  // Spreadsheet rows have no id. One with a new date is still the same thing,
  // as long as its type and title appear once here and once in the file.
  const nameOf = (i: { type?: unknown; title?: unknown }) => `${String(i.type)}|${fold(String(i.title))}`;
  const once = <T extends { type?: unknown; title?: unknown }>(list: readonly T[]) => {
    const seen = new Map<string, T | null>();
    for (const i of list) seen.set(nameOf(i), seen.has(nameOf(i)) ? null : i);
    return seen;
  };
  const mineByName = csv ? once(existing.filter((i) => i.deletedAt === undefined)) : null;
  const rowByName = csv ? once(file.items as Record<string, unknown>[]) : null;
  // A row that only changes details (no date) for something that's here twice changes both.
  let rows = file.items as unknown[];
  if (csv) {
    const mine = new Map<string, Item[]>();
    for (const i of existing) if (i.deletedAt === undefined) mine.set(nameOf(i), [...(mine.get(nameOf(i)) ?? []), i]);
    rows = (rows as Record<string, unknown>[]).flatMap((r) => {
      const all = r.dateFinished === undefined ? (mine.get(nameOf(r)) ?? []) : [];
      return all.length > 1 ? all.map((i) => ({ ...r, id: i.id, dateFinished: i.dateFinished, status: r.status ?? i.status })) : [r];
    });
  }
  const fresh: ImportItem[] = [];
  let duplicates = 0;
  let invalid = 0;

  for (const raw of rows) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      invalid++;
      continue;
    }
    // Own keys only, and every key must be known. This also rejects
    // "__proto__" and "constructor" tricks.
    const keysOfRaw = Object.keys(raw);
    if (keysOfRaw.some((k) => !ALLOWED_KEYS.has(k) && !(csv && k === 'collection'))) {
      invalid++;
      continue;
    }
    let r = raw as Record<string, unknown>;
    const sameName = (rowByName?.get(nameOf(r)) && mineByName?.get(nameOf(r))) || null;
    let collection = '';
    if (csv) {
      const { collection: c, ...rest } = r;
      r = rest;
      if (typeof c === 'string') collection = c.replace(/\s+/g, ' ').trim();
      if (collection.length > MAX_GROUP_NAME) collection = '';
      const d = r.dateFinished;
      // Yours already has a date and tags, so a missing or odd one here doesn't matter.
      if (sameName) r = { ...r, dateFinished: typeof d === 'string' && isValidDate(d) ? d : sameName.dateFinished, tags: [], status: r.status ?? sameName.status };
      else r = { ...r, dateFinished: d ?? today(new Date(now)) };
    }
    const check = validateItem({
      type: r.type, title: r.title, creator: r.creator, status: r.status,
      dateFinished: r.dateFinished, rating: r.rating, note: r.note, tags: r.tags,
      genre: r.genre, audiobook: r.audiobook, animated: r.animated, pages: r.pages, words: r.words, minutes: r.minutes, episodes: r.episodes, meta: r.meta, links: r.links, moods: r.moods, seasons: r.seasons,
    });
    const notebook = validatePages(r.notebook, dataUrlToBlob);
    const cover = r.cover === undefined ? null : dataUrlToBlob(r.cover);
    const timeOk = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= now + 86_400_000);
    if (!check.ok || !timeOk(r.createdAt) || !timeOk(r.updatedAt) || (r.dateFinished === undefined)
      || notebook === null || (r.cover !== undefined && cover === null)) {
      invalid++;
      continue;
    }
    const id = typeof r.id === 'string' && UUID_RE.test(r.id) ? r.id.toLowerCase() : null;
    const key = dupKey(check.value);
    if ((id && ids.has(id)) || keys.has(key) || sameName) {
      duplicates++;
      // Already here: only fill what's empty on yours, never change what you've set.
      const mine = (id && byId.get(id)) || byKey.get(key) || sameName;
      if (mine && id && mine.id !== id) aliases.set(id, mine.id);
      if (mine && !mine.deletedAt && !compared.has(mine.id)) {
        compared.add(mine.id);
        const theirs: Partial<Item> = { ...check.value, ...(cover ? { cover } : {}), ...(notebook.length ? { notebook } : {}) };
        const patch: Fill['patch'] = {};
        for (const k of FILL_KEYS) {
          const v = theirs[k];
          const empty = mine[k] === undefined || mine[k] === '' || (k === 'genre' && !mine.genre);
          if (empty && v !== undefined && v !== '') (patch as Record<string, unknown>)[k] = v;
        }
        if (theirs.title && isRenameOf(theirs.title, mine.title)) patch.title = theirs.title;
        if (Object.keys(patch).length) fills.push({ id: mine.id, patch });
        const from = inGroup.get(mine.id)?.name;
        // A dash takes it out of the collection it's in.
        if (collection === '-') {
          if (from) moves.push({ id: mine.id, title: mine.title, from, to: '', fresh: false });
        } else if (collection && fold(collection) !== fold(from ?? '')) moves.push({ id: mine.id, title: mine.title, ...(from ? { from } : {}), to: collection, fresh: false });
        for (const k of CHANGE_KEYS) {
          const to = theirs[k];
          if (to === undefined || to === '' || to === mine[k] || k in patch || (k === 'status' && r.status === undefined)) continue;
          // Line breaks can change when a spreadsheet is saved again.
          if (k === 'note' && String(to).replace(/\r\n?/g, '\n') === (mine.note ?? '').replace(/\r\n?/g, '\n').trim()) continue;
          changes.push({ id: mine.id, title: mine.title, key: k, ...(mine[k] !== undefined ? { from: mine[k] } : {}), to });
        }
      }
      continue;
    }
    const finalId = id ?? newId();
    ids.add(finalId);
    keys.add(key);
    if (collection && collection !== '-') moves.push({ id: finalId, title: check.value.title, to: collection, fresh: true });
    fresh.push({
      ...check.value,
      id: finalId,
      createdAt: (r.createdAt as number | undefined) ?? now,
      // Keep the file's times so export → import gives identical data.
      updatedAt: (r.updatedAt as number | undefined) ?? (r.createdAt as number | undefined) ?? now,
      ...(notebook.length ? { notebook } : {}),
      ...(cover ? { cover } : {}),
    });
  }

  const shared = cleanShared(file.shared, now);
  return { ok: true, fresh, duplicates, invalid, groups: realias(groupsFromFile(file.groups, now), aliases), fills, changes, moves, ...(shared ? { shared } : {}) };
}

export function describePreview(p: { fresh: unknown[]; duplicates: number; invalid: number; fills?: unknown[] }): string {
  const parts = [`${p.fresh.length} new`];
  if (p.duplicates) parts.push(`${p.duplicates} already in your library`);
  if (p.fills?.length) parts.push(`missing details filled in on ${p.fills.length}`);
  if (p.invalid) parts.push(`${p.invalid} couldn't be read (skipped)`);
  return parts.join(', ');
}
