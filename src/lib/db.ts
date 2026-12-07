import { Dexie, type EntityTable } from 'dexie';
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

export { SCHEMA_VERSION };
