/**
 * Export and import. An imported file is untrusted input: it is size-
 * limited, parsed strictly, and every item goes through the same
 * validation as the add form. Nothing is saved here; the caller shows a
 * preview and saves only after the user confirms.
 */
import { SCHEMA_VERSION, validateItem, type Item } from './model';
import { fold } from './library';

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB is roughly 10,000 items
export const MAX_IMPORT_ITEMS = 20_000;

/** Fields an exported item may have. Anything else makes the item invalid. */
const ALLOWED_KEYS = new Set([
  'id', 'type', 'title', 'creator', 'status', 'dateFinished',
  'rating', 'note', 'tags', 'createdAt', 'updatedAt',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ExportFile {
  app: 'consumed';
  schemaVersion: number;
  exportedAt: string;
  items: Omit<Item, 'cover' | 'deletedAt'>[];
}

/** Active items only. Covers are images and are not included. */
export function toExport(items: Item[], now = new Date()): ExportFile {
  return {
    app: 'consumed',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    items: items
      .filter((i) => i.deletedAt === undefined)
      .map(({ cover: _c, deletedAt: _d, ...rest }) => rest),
  };
}

const CSV_COLUMNS = ['type', 'title', 'creator', 'status', 'dateFinished', 'rating', 'tags', 'note'] as const;

/**
 * One CSV cell. Cells starting with = + - @ (or tab / carriage return) are
 * run as formulas by Excel and Sheets, so they get a leading apostrophe.
 */
export function csvCell(value: unknown): string {
  let s = value === undefined || value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(items: Item[]): string {
  const rows = items
    .filter((i) => i.deletedAt === undefined)
    .map((i) => CSV_COLUMNS.map((c) => csvCell(c === 'tags' ? i.tags.join(', ') : i[c])).join(','));
  // Byte-order mark so Excel reads accents correctly.
  return '﻿' + [CSV_COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}

export function exportFileName(ext: 'json' | 'csv', now = new Date()): string {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `consumed-${d}.${ext}`;
}

export type ImportItem = Omit<Item, 'cover' | 'deletedAt'>;

export type ImportPreview =
  | { ok: false; message: string }
  | { ok: true; fresh: ImportItem[]; duplicates: number; invalid: number };

const dupKey = (i: { type: string; title: string; dateFinished: string }) =>
  `${i.type}|${fold(i.title)}|${i.dateFinished}`;

/**
 * Reads an export file and works out what importing it would do.
 * Messages are fixed strings; nothing from the file is echoed back.
 */
export function previewImport(text: string, existing: Item[], now = Date.now()): ImportPreview {
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, message: 'That file is too big to import (5 MB at most).' };

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, message: "That file isn't a consumed export." };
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
  const fresh: ImportItem[] = [];
  let duplicates = 0;
  let invalid = 0;

  for (const raw of file.items) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      invalid++;
      continue;
    }
    // Own keys only, and every key must be known. This also rejects
    // "__proto__" and "constructor" tricks.
    const keysOfRaw = Object.keys(raw);
    if (keysOfRaw.some((k) => !ALLOWED_KEYS.has(k))) {
      invalid++;
      continue;
    }
    const r = raw as Record<string, unknown>;
    const check = validateItem({
      type: r.type, title: r.title, creator: r.creator, status: r.status,
      dateFinished: r.dateFinished, rating: r.rating, note: r.note, tags: r.tags,
    });
    const timeOk = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= now + 86_400_000);
    if (!check.ok || !timeOk(r.createdAt) || !timeOk(r.updatedAt) || (r.dateFinished === undefined)) {
      invalid++;
      continue;
    }
    const id = typeof r.id === 'string' && UUID_RE.test(r.id) ? r.id.toLowerCase() : null;
    const key = dupKey(check.value);
    if ((id && ids.has(id)) || keys.has(key)) {
      duplicates++;
      continue;
    }
    const finalId = id ?? crypto.randomUUID();
    ids.add(finalId);
    keys.add(key);
    fresh.push({
      ...check.value,
      id: finalId,
      createdAt: (r.createdAt as number | undefined) ?? now,
      // Keep the file's times so export → import gives identical data.
      updatedAt: (r.updatedAt as number | undefined) ?? (r.createdAt as number | undefined) ?? now,
    });
  }

  return { ok: true, fresh, duplicates, invalid };
}

export function describePreview(p: { fresh: unknown[]; duplicates: number; invalid: number }): string {
  const parts = [`${p.fresh.length} new`];
  if (p.duplicates) parts.push(`${p.duplicates} already in your library`);
  if (p.invalid) parts.push(`${p.invalid} couldn't be read (skipped)`);
  return parts.join(', ');
}
