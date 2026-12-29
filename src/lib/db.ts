import { Dexie, type EntityTable } from 'dexie';
import { fold, isExpired } from './library';
import { LENGTH_FIELDS, LIMITS, SCHEMA_VERSION, isRenameOf, newId, today, validateItem, type Item, type ItemStatus, type ItemInput, type FieldError } from './model';
import { INVERSE, cleanLinks, cleanMeta, type ItemLink } from './meta';
import type { LinkKind } from './search/types';
import { validatePages, type Page } from './notebook/page';
import { cleanSeasons } from './episodes';
import { guessGenre, isAnimated } from './genres';
import { MAX_GROUPS, MAX_GROUP_ITEMS, cleanName, settle, type Group } from './groups';

/**
 * Local storage in IndexedDB. Everything stays on this device.
 *
 * Dexie versions are database migrations. To change the schema:
 * add a new `this.version(n).stores(...).upgrade(...)` below and bump
 * SCHEMA_VERSION in model.ts. Never edit an existing version.
 */
export class ConsumedDB extends Dexie {
  items!: EntityTable<Item, 'id'>;
  groups!: EntityTable<Group, 'id'>;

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
    // v3: groups of items that stand together on the shelf.
    this.version(3).stores({
      items: 'id, type, status, dateFinished, updatedAt, deletedAt, *tags, genre',
      groups: 'id, updatedAt, deletedAt, *itemIds',
    });
    // v4: Animation stops being a genre and becomes the Animated mark (films and series).
    this.version(4)
      .stores({
        items: 'id, type, status, dateFinished, updatedAt, deletedAt, *tags, genre',
        groups: 'id, updatedAt, deletedAt, *itemIds',
      })
      .upgrade((tx) =>
        tx.table('items').toCollection().modify((item: Item) => {
          if (item.genre?.toLowerCase() !== 'animation') return;
          if (item.type === 'movie' || item.type === 'series') item.animated = true;
          // The source's own genres often say what it really is.
          const real = guessGenre((item.meta?.genres ?? []).filter((g) => !isAnimated([g])));
          if (real) item.genre = real;
          else delete item.genre;
          item.updatedAt = Date.now();
        }),
      );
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
  // Episodes are ticked off on the item page, not in the edit form: keep them (when the type still fits).
  if (input.seasons === undefined && existing.seasons && (item.type === 'series' || item.type === 'podcast')) {
    item.seasons = existing.seasons;
    const seen = existing.seasons.reduce((n, s) => n + s.watched.length, 0);
    if (seen) item.episodes = seen;
  }
  await database.items.put(item);
  return item;
}

/** Saves seasons and ticked episodes; episodes seen follow. */
export async function setSeasons(id: string, seasons: unknown, database: ConsumedDB = db): Promise<Item | undefined> {
  const clean = cleanSeasons(seasons);
  await database.items.where('id').equals(id).modify((item) => {
    if (item.type !== 'series' && item.type !== 'podcast') return;
    if (clean) {
      item.seasons = clean;
      const seen = clean.reduce((n, s) => n + s.watched.length, 0);
      if (seen) item.episodes = seen;
      else delete item.episodes;
    } else delete item.seasons;
    item.updatedAt = Date.now();
  });
  return database.items.get(id);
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

const HAS_FINISHED = new Set<ItemStatus>(['finished', 'revisiting']);

/**
 * Changes only the status (and the date that goes with it), or the rating.
 * Going back to something you finished keeps the day you finished it.
 * Returns the saved item and a way to put back exactly what was there.
 */
export async function setStatus(
  id: string, change: { status?: ItemStatus; rating?: number }, database: ConsumedDB = db,
): Promise<{ saved: Item; undo: () => Promise<void> } | undefined> {
  const before = await database.items.get(id);
  if (!before) return undefined;
  const status = change.status ?? before.status;
  const keepDate = status === before.status || (HAS_FINISHED.has(status) && HAS_FINISHED.has(before.status));
  await database.items.where('id').equals(id).modify((item) => {
    item.status = status;
    if (!keepDate) item.dateFinished = today();
    if (change.rating !== undefined) item.rating = change.rating;
    item.updatedAt = Math.max(Date.now(), before.updatedAt + 1);
  });
  const undo = async () => {
    await database.items.where('id').equals(id).modify((item) => {
      item.status = before.status;
      item.dateFinished = before.dateFinished;
      if (before.rating === undefined) delete item.rating;
      else item.rating = before.rating;
      item.updatedAt = Math.max(Date.now(), item.updatedAt + 1);
    });
  };
  return { saved: (await database.items.get(id))!, undo };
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
  if (expired.length) await tidyGroups(database);
  return expired.length;
}

// --- Groups -------------------------------------------------------------

/** Live groups, with members that still exist (deleted-but-restorable ones included). */
export async function listGroups(database: ConsumedDB = db): Promise<Group[]> {
  const all = await database.groups.toArray();
  return all.filter((g) => !g.deletedAt);
}

/** The collections to show: one with a single thing left in it isn't one any more. */
export async function listShownGroups(database: ConsumedDB = db): Promise<Group[]> {
  const live = new Set((await listItems(database)).map((i) => i.id));
  return (await listGroups(database)).filter((g) => g.itemIds.filter((id) => live.has(id)).length > 1);
}

/** Keeps groups consistent after items go away for good: see settle(). */
async function tidyGroups(database: ConsumedDB, now = Date.now()): Promise<void> {
  const ids = new Set((await database.items.toCollection().primaryKeys()) as string[]);
  const changed = settle(await database.groups.toArray(), ids, now);
  if (changed.length) await database.groups.bulkPut(changed);
}

/** Takes items out of whatever groups they're in (groups left empty are removed). */
async function release(itemIds: readonly string[], keep: string | null, database: ConsumedDB, now: number) {
  const set = new Set(itemIds);
  const touched = await database.groups.where('itemIds').anyOf([...set]).toArray();
  for (const g of touched) {
    if (g.id === keep || g.deletedAt) continue;
    const left = g.itemIds.filter((id) => !set.has(id));
    const next: Group = left.length ? { ...g, itemIds: left, updatedAt: now } : { ...g, itemIds: [], deletedAt: now, updatedAt: now };
    if (next.coverFrom && !left.includes(next.coverFrom)) delete next.coverFrom;
    await database.groups.put(next);
  }
}

/** Makes a group of these items, moving them out of any other group. */
export async function createGroup(name: string, itemIds: readonly string[], database: ConsumedDB = db): Promise<Group> {
  const ids = [...new Set(itemIds)].slice(0, MAX_GROUP_ITEMS);
  if (ids.length === 0) throw new Error('A collection needs something in it.');
  return database.transaction('rw', database.groups, database.items, async () => {
    if ((await database.groups.count()) >= MAX_GROUPS) throw new Error('Too many collections.');
    const real = (await database.items.bulkGet(ids)).filter((i): i is Item => !!i).map((i) => i.id);
    if (!real.length) throw new Error('A collection needs something in it.');
    const now = Date.now();
    await release(real, null, database, now);
    const g: Group = { id: newId(), name: cleanName(name), itemIds: real, createdAt: now, updatedAt: now };
    await database.groups.add(g);
    return g;
  });
}

async function changeGroup(id: string, fn: (g: Group) => Group | null, database: ConsumedDB): Promise<void> {
  await database.transaction('rw', database.groups, database.items, async () => {
    const g = await database.groups.get(id);
    if (!g || g.deletedAt) return;
    const now = Date.now();
    const next = fn({ ...g });
    if (!next || next.itemIds.length === 0) {
      await database.groups.put({ ...g, itemIds: [], deletedAt: now, updatedAt: now });
      return;
    }
    if (next.coverFrom && !next.itemIds.includes(next.coverFrom)) delete next.coverFrom;
    await database.groups.put({ ...next, updatedAt: now });
  });
}

export const renameGroup = (id: string, name: string, database: ConsumedDB = db) =>
  changeGroup(id, (g) => ({ ...g, name: cleanName(name, g.name) }), database);

/** Its own image (null removes it). */
export async function setGroupCover(id: string, cover: Blob | null, database: ConsumedDB = db): Promise<void> {
  if (cover && (!isStorableImage(cover) || cover.size > MAX_COVER_BYTES)) throw new Error('That image is too big or not a JPEG, PNG or WebP.');
  await changeGroup(id, (g) => {
    if (cover) {
      g.cover = cover;
      delete g.coverFrom;
    } else delete g.cover;
    return g;
  }, database);
}

/** Use a member's cover (null: the first member's, the default). */
export const setGroupCoverFrom = (id: string, itemId: string | null, database: ConsumedDB = db) =>
  changeGroup(id, (g) => {
    delete g.cover;
    if (itemId && g.itemIds.includes(itemId)) g.coverFrom = itemId;
    else delete g.coverFrom;
    return g;
  }, database);

/** Adds items (moving them out of other groups). */
export async function addToGroup(id: string, itemIds: readonly string[], database: ConsumedDB = db): Promise<void> {
  await database.transaction('rw', database.groups, database.items, async () => {
    await release(itemIds, id, database, Date.now());
    await changeGroup(id, (g) => ({ ...g, itemIds: [...new Set([...g.itemIds, ...itemIds])].slice(0, MAX_GROUP_ITEMS) }), database);
  });
}

/** What fileAway changed: each collection before and after (before is missing for a new one). */
export interface Filed { before?: Group; after: Group }

/**
 * Puts things into collections by name, making the ones that aren't there yet. No name takes them out of theirs.
 * All or nothing. Returns what it changed, so it can be undone.
 */
export async function fileAway(moves: readonly { id: string; to: string }[], database: ConsumedDB = db): Promise<Filed[]> {
  if (!moves.length) return [];
  const byName = new Map<string, { name: string; ids: string[] }>();
  const out = moves.filter((m) => !m.to).map((m) => m.id);
  for (const { id, to } of moves) {
    if (!to) continue;
    const name = cleanName(to);
    const entry = byName.get(fold(name)) ?? { name, ids: [] };
    entry.ids.push(id);
    byName.set(fold(name), entry);
  }
  return database.transaction('rw', database.groups, database.items, async () => {
    const before = new Map((await listGroups(database)).map((g) => [g.id, g]));
    if (out.length) await release(out, null, database, Date.now());
    for (const [key, { name, ids }] of byName) {
      const there = (await listGroups(database)).find((g) => fold(g.name) === key);
      if (new Set([...(there?.itemIds ?? []), ...ids]).size > MAX_GROUP_ITEMS) throw new Error('Too many things in one collection.');
      if (there) await addToGroup(there.id, ids, database);
      else await createGroup(name, ids, database);
    }
    return (await database.groups.toArray())
      .filter((g) => (before.has(g.id) ? before.get(g.id)!.updatedAt !== g.updatedAt || before.get(g.id)!.itemIds.join() !== g.itemIds.join() : !g.deletedAt))
      .map((after) => ({ ...(before.has(after.id) ? { before: before.get(after.id)! } : {}), after }));
  });
}

/** Puts collections back as they were before fileAway, except ones edited since. */
export async function undoFileAway(done: readonly Filed[], database: ConsumedDB = db): Promise<void> {
  await database.transaction('rw', database.groups, database.items, async () => {
    const now = Date.now();
    for (const { before, after } of done) {
      const g = await database.groups.get(after.id);
      if (!g || g.updatedAt !== after.updatedAt || g.itemIds.join() !== after.itemIds.join()) continue;
      await database.groups.put(before ? { ...before, updatedAt: now } : { ...g, itemIds: [], deletedAt: now, updatedAt: now });
    }
    await tidyGroups(database, now);
  });
}

/** Takes items out; they stand on their own again. The group goes when empty. */
export const removeFromGroup = (id: string, itemIds: readonly string[], database: ConsumedDB = db) =>
  changeGroup(id, (g) => ({ ...g, itemIds: g.itemIds.filter((x) => !itemIds.includes(x)) }), database);

export const reorderGroup = (id: string, itemIds: readonly string[], database: ConsumedDB = db) =>
  changeGroup(id, (g) => {
    const order = itemIds.filter((x) => g.itemIds.includes(x));
    return { ...g, itemIds: [...order, ...g.itemIds.filter((x) => !order.includes(x))] };
  }, database);

/** Divides a group: these items become a new group of their own. */
export async function splitGroup(id: string, itemIds: readonly string[], name: string, database: ConsumedDB = db): Promise<Group> {
  return database.transaction('rw', database.groups, database.items, async () => {
    const g = await database.groups.get(id);
    const moving = itemIds.filter((x) => g?.itemIds.includes(x));
    if (!g || !moving.length) throw new Error('Pick what to move.');
    return createGroup(name, moving, database);
  });
}

/** Combines another group into this one; the other one goes. */
export async function combineGroups(into: string, from: string, database: ConsumedDB = db): Promise<void> {
  if (into === from) return;
  await database.transaction('rw', database.groups, database.items, async () => {
    const src = await database.groups.get(from);
    if (!src || src.deletedAt) return;
    await addToGroup(into, src.itemIds, database);
  });
}

/** Ungroups: the group goes, its items stay. */
export const ungroup = (id: string, database: ConsumedDB = db) => changeGroup(id, () => null, database);

/** Saves groups from a backup or sync file, then makes everything consistent. */
export async function putGroups(groups: readonly Group[], database: ConsumedDB = db): Promise<void> {
  if (!groups.length) return;
  await database.transaction('rw', database.groups, database.items, async () => {
    await database.groups.bulkPut([...groups]);
    await tidyGroups(database);
  });
}

/** Every group, deleted ones included (for sync). */
export const allGroups = (database: ConsumedDB = db) => database.groups.toArray();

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

/** Fills empty details on things already here (from an import). What's set is never changed. */
export async function fillEmpty(fills: readonly { id: string; patch: Partial<Item> }[], database: ConsumedDB = db): Promise<number> {
  let n = 0;
  await database.transaction('rw', database.items, async () => {
    for (const { id, patch } of fills) {
      const mine = await database.items.get(id);
      if (!mine || mine.deletedAt) continue;
      const add = Object.fromEntries(Object.entries(patch).filter(([k, v]) => v !== undefined
        && (k === 'title' ? typeof v === 'string' && isRenameOf(v, mine.title) : mine[k as keyof Item] === undefined || mine[k as keyof Item] === '')));
      if (!Object.keys(add).length) continue;
      const next = { ...mine, ...add, updatedAt: Date.now() } as Item;
      const ok = validateItem(next);
      if (!ok.ok) continue;
      await database.items.put(next);
      n++;
    }
  });
  return n;
}

export interface Replaced { id: string; key: keyof Item; from: unknown; to: unknown }

/**
 * Replaces details on things already here, after someone chose to (from an import).
 * All or nothing. Returns what it replaced, so it can be undone.
 */
export async function replaceDetails(changes: readonly { id: string; key: keyof Item; to: unknown }[], database: ConsumedDB = db): Promise<Replaced[]> {
  const byId = new Map<string, { key: keyof Item; to: unknown }[]>();
  for (const { id, key, to } of changes) byId.set(id, [...(byId.get(id) ?? []), { key, to }]);
  const done: Replaced[] = [];
  await database.transaction('rw', database.items, async () => {
    for (const [id, list] of byId) {
      const mine = await database.items.get(id);
      if (!mine || mine.deletedAt) continue;
      const next: Record<string, unknown> = { ...mine, updatedAt: Date.now() };
      for (const { key, to } of list) {
        if (to === undefined) delete next[key];
        else next[key] = to;
      }
      const check = validateItem(next as unknown as ItemInput);
      if (!check.ok) throw new ValidationError(check.errors);
      await database.items.put(next as unknown as Item);
      done.push(...list.map(({ key, to }) => ({ id, key, from: mine[key], to })));
    }
  });
  return done;
}

/** Puts back what replaceDetails changed, except what has been edited since. */
export async function undoReplace(done: readonly Replaced[], database: ConsumedDB = db): Promise<number> {
  const back: { id: string; key: keyof Item; to: unknown }[] = [];
  for (const { id, key, from, to } of done) {
    if ((await database.items.get(id))?.[key] === to) back.push({ id, key, to: from });
  }
  return new Set((await replaceDetails(back, database)).map((d) => d.id)).size;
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
 * bug in the editor can never store something unreadable. Returns what was stored.
 */
export async function saveNotebook(id: string, pages: Page[], database: ConsumedDB = db): Promise<Page[]> {
  const checked = validatePages(pages, (v) => (v instanceof Blob && isStorableImage(v) ? v : null));
  if (checked === null) throw new Error('Those pages could not be saved.');
  await database.items.where('id').equals(id).modify((item) => {
    if (checked.length) item.notebook = checked;
    else delete item.notebook;
    item.updatedAt = Date.now();
  });
  return checked;
}

/** Sets categories for many items at once (from AI or lookup suggestions). */
/** Fills a category or creator only where it's empty; never overwrites what you typed. */
export async function fillBlanks(id: string, v: { genre?: string; creator?: string; animated?: boolean; minutes?: number; episodes?: number; pages?: number; words?: number }, replaceVagueGenre = false, database: ConsumedDB = db): Promise<void> {
  await database.items.where('id').equals(id).modify((item) => {
    let changed = false;
    if (v.genre && (!item.genre || (replaceVagueGenre && item.genre === 'Literary fiction')) && v.genre.length <= LIMITS.genre) {
      item.genre = v.genre;
      changed = true;
    }
    if (typeof v.animated === 'boolean' && item.animated === undefined && (item.type === 'movie' || item.type === 'series')) {
      item.animated = v.animated;
      changed = true;
    }
    // Lengths: only empty ones, only those that fit the type (a film has no pages).
    const fits = LENGTH_FIELDS[item.type] as readonly string[];
    const ok = (n: number | undefined, max: number) => !!n && Number.isInteger(n) && n > 0 && n <= max;
    if (ok(v.minutes, 100_000) && !item.minutes && fits.includes('minutes')) {
      item.minutes = v.minutes;
      changed = true;
    }
    if (ok(v.episodes, 10_000) && !item.episodes && !item.seasons && fits.includes('episodes')) {
      item.episodes = v.episodes;
      changed = true;
    }
    if (ok(v.pages, 100_000) && !item.pages && fits.includes('pages')) {
      item.pages = v.pages;
      changed = true;
    }
    if (ok(v.words, 50_000_000) && !item.words && fits.includes('words')) {
      item.words = v.words;
      changed = true;
    }
    if (v.creator && !item.creator && v.creator.trim().length <= LIMITS.creator) {
      item.creator = v.creator.trim();
      changed = true;
    }
    if (changed) item.updatedAt = Date.now();
  });
}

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
