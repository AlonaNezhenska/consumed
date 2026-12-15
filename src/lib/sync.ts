/**
 * Two-way file sync (M10).
 *
 * Syncs your library through a single JSON file in a folder you already
 * sync (OneDrive, iCloud Drive, Dropbox, Google Drive) — no account and
 * no server. Every file is treated as untrusted input and validated with
 * the same rules as import. Conflicts are resolved per item using the
 * newest updatedAt timestamp, including soft-delete tombstones.
 */
import { SCHEMA_VERSION, newId, validateItem, type Item } from './model';
import { fold, isExpired } from './library';
import { mapImages, validatePages } from './notebook/page';
import { MAX_IMPORT_BYTES, MAX_IMPORT_ITEMS, dataUrlToBlob, groupsFromFile, groupsToFile } from './portability';
import type { Group } from './groups';
import { cleanLinks } from './meta';
import { cleanShared, isEmptyShared, readShared, type Shared } from './shared';

const SYNC_ALLOWED_KEYS = new Set([
  'id', 'type', 'title', 'creator', 'status', 'dateFinished',
  'rating', 'note', 'tags', 'createdAt', 'updatedAt', 'deletedAt',
  'genre', 'audiobook', 'animated', 'pages', 'words', 'minutes', 'episodes', 'notebook', 'cover', 'meta', 'links', 'moods', 'seasons',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SyncFile {
  app: 'consumed';
  schemaVersion: number;
  exportedAt: string;
  syncedAt: string;
  items: (Omit<Item, 'cover' | 'notebook'> & { cover?: string; notebook?: unknown[] })[];
  groups?: (Omit<Group, 'cover'> & { cover?: string })[];
  /** Your own genres and universe names. Older copies of the app ignore it. */
  shared?: Shared;
}

export type ParseSyncResult =
  | { ok: false; message: string }
  | { ok: true; items: Item[]; invalid: number; groups: Group[]; shared?: Shared };

export interface SyncMergeResult {
  added: number;
  updated: number;
  deleted: number;
  pushed: number;
  unchanged: number;
  invalid: number;
  merged: Item[];
  toSave: Item[];
  remoteChanged: boolean;
  /** Same thing added on two devices under two ids: theirs → ours. */
  aliases: Map<string, string>;
}

const dupKey = (i: { type: string; title: string; dateFinished: string }) =>
  `${i.type}|${fold(i.title)}|${i.dateFinished}`;

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(bin)}`;
}

/**
 * Serialises the library for two-way sync, including non-expired
 * Recently deleted items so deletes propagate to other devices.
 */
export async function toSyncFile(items: Item[], now = new Date(), groups: readonly Group[] = []): Promise<SyncFile> {
  const nowMs = now.getTime();
  const iso = now.toISOString();
  const kept = items.filter((i) => i.deletedAt === undefined || !isExpired(i.deletedAt, nowMs));
  const out: SyncFile['items'] = [];

  for (const item of kept) {
    const { cover, notebook, ...rest } = item;
    const entry: SyncFile['items'][number] = { ...rest };
    if (cover) entry.cover = await blobToDataUrl(cover);
    if (notebook?.length) entry.notebook = await mapImages(notebook, blobToDataUrl);
    out.push(entry);
  }

  const shared = readShared();
  return {
    app: 'consumed',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: iso,
    syncedAt: iso,
    items: out,
    ...(groups.length ? { groups: await groupsToFile(groups, true) } : {}),
    ...(isEmptyShared(shared) ? {} : { shared }),
  };
}

/**
 * Parses and validates a sync file (or regular consumed JSON backup).
 * An empty file is treated as an empty library so a newly created file
 * can be synced immediately.
 */
export function parseSyncFile(text: string, now = Date.now()): ParseSyncResult {
  if (text.length > MAX_IMPORT_BYTES) {
    return { ok: false, message: 'That sync file is too big (100 MB at most).' };
  }
  if (text.trim() === '') {
    return { ok: true, items: [], invalid: 0, groups: [] };
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, message: "That file isn't a consumed sync file." };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { ok: false, message: "That file isn't a consumed sync file." };
  }
  const file = data as Record<string, unknown>;
  if (file.app !== 'consumed' || !Array.isArray(file.items)) {
    return { ok: false, message: "That file isn't a consumed sync file." };
  }
  if (typeof file.schemaVersion !== 'number' || file.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, message: 'That sync file is from a newer version of consumed. Update the app first.' };
  }
  if (file.items.length > MAX_IMPORT_ITEMS) {
    return { ok: false, message: 'That sync file has too many items.' };
  }

  const timeOk = (v: unknown) =>
    v === undefined || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= now + 86_400_000);

  const items: Item[] = [];
  let invalid = 0;

  for (const raw of file.items) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      invalid++;
      continue;
    }
    const keys = Object.keys(raw);
    if (keys.some((k) => !SYNC_ALLOWED_KEYS.has(k))) {
      invalid++;
      continue;
    }
    const r = raw as Record<string, unknown>;
    const check = validateItem({
      type: r.type, title: r.title, creator: r.creator, status: r.status,
      dateFinished: r.dateFinished, rating: r.rating, note: r.note, tags: r.tags,
      genre: r.genre, audiobook: r.audiobook, animated: r.animated, pages: r.pages, words: r.words,
      minutes: r.minutes, episodes: r.episodes, meta: r.meta, links: r.links, moods: r.moods, seasons: r.seasons,
    });
    const notebook = validatePages(r.notebook, dataUrlToBlob);
    const cover = r.cover === undefined ? null : dataUrlToBlob(r.cover);
    if (
      !check.ok ||
      r.dateFinished === undefined ||
      !timeOk(r.createdAt) ||
      !timeOk(r.updatedAt) ||
      !timeOk(r.deletedAt) ||
      notebook === null ||
      (r.cover !== undefined && cover === null)
    ) {
      invalid++;
      continue;
    }
    const id = typeof r.id === 'string' && UUID_RE.test(r.id) ? r.id.toLowerCase() : newId();
    const createdAt = (r.createdAt as number | undefined) ?? now;
    const updatedAt = (r.updatedAt as number | undefined) ?? createdAt;
    const deletedAt = r.deletedAt as number | undefined;
    items.push({
      ...check.value,
      id,
      createdAt,
      updatedAt,
      ...(notebook.length ? { notebook } : {}),
      ...(cover ? { cover } : {}),
      ...(deletedAt !== undefined ? { deletedAt } : {}),
    });
  }

  const shared = cleanShared(file.shared, now);
  return { ok: true, items, invalid, groups: groupsFromFile(file.groups, now), ...(shared ? { shared } : {}) };
}

/**
 * Merges local and remote libraries using last-write-wins per item (updatedAt).
 * Soft-deletes propagate when the remote delete is newer than the local edit.
 */
export function mergeLibraries(local: Item[], remote: Item[], invalid = 0, now = Date.now()): SyncMergeResult {
  const mergedById = new Map<string, Item>();
  const activeKeyToId = new Map<string, string>();
  const remoteSeenIds = new Set<string>();

  for (const item of local) {
    mergedById.set(item.id, item);
    if (item.deletedAt === undefined) {
      activeKeyToId.set(dupKey(item), item.id);
    }
  }

  let added = 0;
  let updated = 0;
  let deleted = 0;
  let unchanged = 0;
  let pushed = 0;
  const toSave: Item[] = [];
  const aliases = new Map<string, string>();
  /** The other copy, for things that turned out to be the same: its links are kept too. */
  const twins: [string, Item][] = [];

  for (const rem of remote) {
    if (rem.deletedAt !== undefined && isExpired(rem.deletedAt, now)) {
      continue;
    }

    let matchId = mergedById.has(rem.id) ? rem.id : undefined;
    if (!matchId && rem.deletedAt === undefined) {
      matchId = activeKeyToId.get(dupKey(rem));
    }

    if (!matchId) {
      mergedById.set(rem.id, rem);
      if (rem.deletedAt === undefined) activeKeyToId.set(dupKey(rem), rem.id);
      remoteSeenIds.add(rem.id);
      toSave.push(rem);
      added++;
      continue;
    }

    const loc = mergedById.get(matchId)!;
    remoteSeenIds.add(loc.id);
    if (rem.id !== loc.id) {
      aliases.set(rem.id, loc.id);
      twins.push([loc.id, rem.updatedAt > loc.updatedAt ? loc : rem]);
    }

    if (rem.updatedAt > loc.updatedAt) {
      const next: Item = { ...rem, id: loc.id };
      mergedById.set(loc.id, next);
      toSave.push(next);
      if (loc.deletedAt === undefined && next.deletedAt !== undefined) {
        deleted++;
      } else {
        updated++;
      }
    } else if (loc.updatedAt > rem.updatedAt) {
      pushed++;
    } else {
      unchanged++;
    }
  }

  // Two copies of one thing became one: links follow it, and links only one copy had are kept.
  if (aliases.size) {
    const tidy = (item: Item, extra: Item['links'] = []) => {
      const all = [...(item.links ?? []), ...(extra ?? [])].map((l) => ({ ...l, to: aliases.get(l.to) ?? l.to })).filter((l) => l.to !== item.id);
      return cleanLinks(all);
    };
    const put = (next: Item) => {
      mergedById.set(next.id, next);
      const at = toSave.findIndex((i) => i.id === next.id);
      if (at >= 0) toSave[at] = next;
      else toSave.push(next);
    };
    for (const [id, other] of twins) {
      const item = mergedById.get(id)!;
      const links = tidy(item, other.links);
      if (links && links.length > (item.links?.length ?? 0)) put({ ...item, links, updatedAt: Math.max(now, item.updatedAt + 1) });
    }
    for (const item of [...toSave]) {
      if (!item.links?.some((l) => aliases.has(l.to))) continue;
      const links = tidy(item);
      const next: Item = { ...item };
      if (links) next.links = links;
      else delete next.links;
      put(next);
    }
  }

  // Count local items that don't exist in remote yet (they will be written out).
  for (const item of local) {
    if (!remoteSeenIds.has(item.id)) {
      if (item.deletedAt === undefined || !isExpired(item.deletedAt, now)) {
        pushed++;
      }
    }
  }

  const merged = [...mergedById.values()].filter(
    (i) => i.deletedAt === undefined || !isExpired(i.deletedAt, now),
  );

  return {
    added,
    updated,
    deleted,
    pushed,
    unchanged,
    invalid,
    merged,
    toSave,
    aliases,
    remoteChanged: pushed > 0 || (remote.length === 0 && merged.length > 0),
  };
}

/** Groups from the other copy, with members under the ids they have here. */
export function realias(groups: Group[], aliases: ReadonlyMap<string, string>): Group[] {
  if (!aliases.size) return groups;
  return groups.map((g) => ({
    ...g,
    itemIds: [...new Set(g.itemIds.map((id) => aliases.get(id) ?? id))],
    ...(g.coverFrom ? { coverFrom: aliases.get(g.coverFrom) ?? g.coverFrom } : {}),
  }));
}

export function describeSync(r: Pick<SyncMergeResult, 'added' | 'updated' | 'deleted' | 'pushed' | 'invalid'>): string {
  const parts: string[] = [];
  if (r.added) parts.push(`${r.added} added`);
  if (r.updated) parts.push(`${r.updated} updated`);
  if (r.deleted) parts.push(`${r.deleted} deleted`);
  if (r.pushed) parts.push(`${r.pushed} sent to sync file`);
  if (r.invalid) parts.push(`${r.invalid} skipped`);
  return parts.length ? parts.join(', ') : 'Already up to date';
}
