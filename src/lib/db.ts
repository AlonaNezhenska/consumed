import { Dexie, type EntityTable } from 'dexie';
import { isExpired } from './library';
import { LIMITS, SCHEMA_VERSION, newId, validateItem, type Item, type ItemInput, type FieldError } from './model';
import { INVERSE, cleanLinks, cleanMeta, type ItemLink } from './meta';
import type { LinkKind } from './search/types';
import { validatePages, type Page } from './notebook/page';

/**
 * Local storage in IndexedDB. Everything stays on this device.
 *
 * Dexie versions are database migrations. To change the schema:
 * add a new `this.version(n).stores(...).upgrade(...)` below and bump
 * SCHEMA_VERSION in model.ts. Never edit an existing version.
 */
export class ConsumedDB extends Dexie {
  items!: EntityTable<Item, 'id'>;

  constructor(name = 'consumed') {
    super(name);
    this.version(1).stores({
      // Primary key first, then indexes. Blobs and free text are not indexed.
      items: 'id, type, status, dateFinished, updatedAt, deletedAt, *tags',
    });
    // v2: genre, length, audiobook and journal fields. All optional, so old
    // items need no change; genre is indexed for the shelf.
    this.version(2).stores({
      items: 'id, type, status, dateFinished, updatedAt, deletedAt, *tags, genre',
    });
  }
}

export const db = new ConsumedDB();

export class ValidationError extends Error {
  constructor(public errors: FieldError[]) {
    super('Item failed validation');
  }
}

/** The storage layer validates too, so nothing invalid is ever saved. */
export async function addItem(input: ItemInput, database: ConsumedDB = db): Promise<Item> {
  const result = validateItem(input);
  if (!result.ok) throw new ValidationError(result.errors);
  const now = Date.now();
  const item: Item = { ...result.value, id: newId(), createdAt: now, updatedAt: now };
  await database.items.add(item);
  return item;
}

export async function updateItem(id: string, input: ItemInput, database: ConsumedDB = db): Promise<Item> {
  const result = validateItem(input);
  if (!result.ok) throw new ValidationError(result.errors);
  const existing = await database.items.get(id);
  if (!existing) throw new Error('Item not found');
  const item: Item = {
    ...result.value,
    id,
    createdAt: existing.createdAt,
    updatedAt: Date.now(),
    ...(existing.cover ? { cover: existing.cover } : {}),
    ...(existing.notebook?.length ? { notebook: existing.notebook } : {}),
    ...(existing.deletedAt ? { deletedAt: existing.deletedAt } : {}),
  };
  // The edit form doesn't carry search details or links: keep them.
  if (input.meta === undefined && existing.meta) item.meta = existing.meta;
  if (input.links === undefined && existing.links) item.links = existing.links;
  await database.items.put(item);
  return item;
}

/** Sets or clears the search details kept with an item. */
export async function setMeta(id: string, meta: unknown, database: ConsumedDB = db): Promise<void> {
  const clean = cleanMeta(meta);
  await database.items.where('id').equals(id).modify((item) => {
    if (clean) item.meta = clean;
    else delete item.meta;
    item.updatedAt = Date.now();
  });
}

/**
 * Links two items, written on both so it reads right from either side
 * ("Part of" on the season, "Includes" on the show). Neither is merged into the other.
 */
export async function linkItems(from: string, to: string, kind: LinkKind, database: ConsumedDB = db): Promise<void> {
  if (from === to) return;
  await database.transaction('rw', database.items, async () => {
    const a = await database.items.get(from);
    const b = await database.items.get(to);
    if (!a || !b) return;
    const now = Date.now();
    const add = (list: ItemLink[] | undefined, l: ItemLink) => cleanLinks([...(list ?? []).filter((x) => x.to !== l.to), l]);
    await database.items.update(from, { links: add(a.links, { to, kind }), updatedAt: now });
    await database.items.update(to, { links: add(b.links, { to: from, kind: INVERSE[kind] }), updatedAt: now });
  });
}

export async function unlinkItems(a: string, b: string, database: ConsumedDB = db): Promise<void> {
  await database.transaction('rw', database.items, async () => {
    const now = Date.now();
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const it = await database.items.get(x);
      if (!it?.links) continue;
      const links = cleanLinks(it.links.filter((l) => l.to !== y));
      await database.items.update(x, { links, updatedAt: now });
    }
  });
}

/** Moves an item to Recently deleted. It can be restored. */
export async function softDelete(id: string, database: ConsumedDB = db): Promise<void> {
  await database.items.update(id, { deletedAt: Date.now(), updatedAt: Date.now() });
}

export async function restore(id: string, database: ConsumedDB = db): Promise<void> {
  await database.items.where('id').equals(id).modify((item) => {
    delete item.deletedAt;
    item.updatedAt = Date.now();
  });
}

/** Active items, newest first. */
export async function listItems(database: ConsumedDB = db): Promise<Item[]> {
  const all = await database.items.orderBy('dateFinished').reverse().toArray();
  return all.filter((item) => item.deletedAt === undefined);
}

export async function getItem(id: string, database: ConsumedDB = db): Promise<Item | undefined> {
  return database.items.get(id);
}

/** Items in Recently deleted, most recently deleted first. */
export async function listDeleted(database: ConsumedDB = db): Promise<Item[]> {
  const all = await database.items.toArray();
  return all
    .filter((item) => item.deletedAt !== undefined)
    .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
}

/**
 * Removes an item for good. Only allowed for items already in Recently
 * deleted, so a single tap can never destroy an active item.
 */
export async function purgeItem(id: string, database: ConsumedDB = db): Promise<void> {
  const item = await database.items.get(id);
  if (!item || item.deletedAt === undefined) throw new Error('Only deleted items can be removed for good');
  await database.items.delete(id);
}

/** Removes items that have been in Recently deleted for 30 days. Returns how many. */
export async function purgeExpired(now = Date.now(), database: ConsumedDB = db): Promise<number> {
  const deleted = await listDeleted(database);
  const expired = deleted.filter((i) => i.deletedAt !== undefined && isExpired(i.deletedAt, now)).map((i) => i.id);
  await database.items.bulkDelete(expired);
  return expired.length;
}

/**
 * Saves items from an import preview, all or nothing. Each one is
 * validated again here, like every other way into storage.
 */
export async function importItems(items: Omit<Item, 'deletedAt'>[], database: ConsumedDB = db): Promise<number> {
  const checked: Item[] = items.map((raw) => {
    const result = validateItem(raw);
    if (!result.ok) throw new ValidationError(result.errors);
    const notebook = validatePages(raw.notebook, (v) => (v instanceof Blob && isStorableImage(v) ? v : null));
    if (notebook === null) throw new Error('Bad notebook');
    if (raw.cover && !isStorableImage(raw.cover)) throw new Error('Bad cover');
    return {
      ...result.value, id: raw.id, createdAt: raw.createdAt, updatedAt: raw.updatedAt,
      ...(notebook.length ? { notebook } : {}),
      ...(raw.cover ? { cover: raw.cover } : {}),
    };
  });
  await database.transaction('rw', database.items, () => database.items.bulkAdd(checked));
  return checked.length;
}

/**
 * Applies merged items from a two-way sync in a single transaction.
 * Unlike importItems, this can update existing items and sync soft-deletes.
 */
export async function applySync(items: Item[], database: ConsumedDB = db): Promise<number> {
  if (items.length === 0) return 0;
  const checked: Item[] = items.map((raw) => {
    const result = validateItem(raw);
    if (!result.ok) throw new ValidationError(result.errors);
    const notebook = validatePages(raw.notebook, (v) => (v instanceof Blob && isStorableImage(v) ? v : null));
    if (notebook === null) throw new Error('Bad notebook');
    if (raw.cover && !isStorableImage(raw.cover)) throw new Error('Bad cover');
    if (raw.deletedAt !== undefined && (typeof raw.deletedAt !== 'number' || !Number.isFinite(raw.deletedAt) || raw.deletedAt < 0)) {
      throw new Error('Bad deletedAt');
    }
    return {
      ...result.value,
      id: raw.id,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
      ...(notebook.length ? { notebook } : {}),
      ...(raw.cover ? { cover: raw.cover } : {}),
      ...(raw.deletedAt !== undefined ? { deletedAt: raw.deletedAt } : {}),
    };
  });
  await database.transaction('rw', database.items, () => database.items.bulkPut(checked));
  return checked.length;
}

export const MAX_COVER_BYTES = 2 * 1024 * 1024;

export const isStorableImage = (b: Blob) =>
  /^image\/(jpeg|png|webp)$/.test(b.type) && b.size > 0 && b.size <= MAX_COVER_BYTES;

/** Sets or removes an item's cover. Only real images up to 2 MB are kept. */
export async function setCover(id: string, cover: Blob | null, database: ConsumedDB = db): Promise<void> {
  if (cover && !isStorableImage(cover)) {
    throw new Error('Not an image we can store');
  }
  await database.items.where('id').equals(id).modify((item) => {
    if (cover) item.cover = cover;
    else delete item.cover;
    item.updatedAt = Date.now();
  });
}

/**
 * Saves an item's notebook pages. They are checked like an import, so a
 * bug in the editor can never store something unreadable.
 */
export async function saveNotebook(id: string, pages: Page[], database: ConsumedDB = db): Promise<void> {
  const checked = validatePages(pages, (v) => (v instanceof Blob && isStorableImage(v) ? v : null));
  if (checked === null) throw new Error('Those pages could not be saved.');
  await database.items.where('id').equals(id).modify((item) => {
    if (checked.length) item.notebook = checked;
    else delete item.notebook;
    item.updatedAt = Date.now();
  });
}

/** Sets categories for many items at once (from AI or lookup suggestions). */
export async function setGenres(genres: Map<string, string>, database: ConsumedDB = db): Promise<void> {
  await database.transaction('rw', database.items, async () => {
    for (const [id, genre] of genres) {
      const g = genre.trim();
      if (!g || g.length > LIMITS.genre) continue;
      await database.items.update(id, { genre: g, updatedAt: Date.now() });
    }
  });
}

export { SCHEMA_VERSION };
