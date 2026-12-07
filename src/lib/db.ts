import { Dexie, type EntityTable } from 'dexie';
import { isExpired } from './library';
import { SCHEMA_VERSION, validateItem, type Item, type ItemInput, type FieldError } from './model';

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
  const item: Item = { ...result.value, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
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
    ...(existing.deletedAt ? { deletedAt: existing.deletedAt } : {}),
  };
  await database.items.put(item);
  return item;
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
export async function importItems(items: Omit<Item, 'cover' | 'deletedAt'>[], database: ConsumedDB = db): Promise<number> {
  const checked: Item[] = items.map((raw) => {
    const result = validateItem(raw);
    if (!result.ok) throw new ValidationError(result.errors);
    return { ...result.value, id: raw.id, createdAt: raw.createdAt, updatedAt: raw.updatedAt };
  });
  await database.transaction('rw', database.items, () => database.items.bulkAdd(checked));
  return checked.length;
}

export const MAX_COVER_BYTES = 2 * 1024 * 1024;

/** Sets or removes an item's cover. Only real images up to 2 MB are kept. */
export async function setCover(id: string, cover: Blob | null, database: ConsumedDB = db): Promise<void> {
  if (cover && (!/^image\/(jpeg|png|webp)$/.test(cover.type) || cover.size === 0 || cover.size > MAX_COVER_BYTES)) {
    throw new Error('Not an image we can store');
  }
  await database.items.where('id').equals(id).modify((item) => {
    if (cover) item.cover = cover;
    else delete item.cover;
    item.updatedAt = Date.now();
  });
}

export { SCHEMA_VERSION };
