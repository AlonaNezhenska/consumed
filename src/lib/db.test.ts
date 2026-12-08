import { afterEach, describe, expect, it } from 'vitest';
import { ConsumedDB, ValidationError, addItem, importItems, listDeleted, listItems, purgeExpired, purgeItem, restore, softDelete, updateItem } from './db';

let n = 0;
const fresh = () => new ConsumedDB(`test-${n++}`);
const open: ConsumedDB[] = [];
afterEach(async () => {
  for (const d of open.splice(0)) await d.delete();
});

describe('storage layer', () => {
  it('adds and lists items newest first', async () => {
    const d = fresh(); open.push(d);
    await addItem({ type: 'book', title: 'Old', dateFinished: '2026-01-01' }, d);
    await addItem({ type: 'movie', title: 'New', dateFinished: '2026-12-01' }, d);
    expect((await listItems(d)).map((i) => i.title)).toEqual(['New', 'Old']);
  });

  it('refuses invalid items', async () => {
    const d = fresh(); open.push(d);
    await expect(addItem({ type: 'book', title: '' }, d)).rejects.toBeInstanceOf(ValidationError);
    expect(await d.items.count()).toBe(0);
  });

  it('soft-deletes and restores', async () => {
    const d = fresh(); open.push(d);
    const item = await addItem({ type: 'book', title: 'Dune' }, d);
    await softDelete(item.id, d);
    expect(await listItems(d)).toHaveLength(0);
    expect(await d.items.count()).toBe(1);
    await restore(item.id, d);
    expect(await listItems(d)).toHaveLength(1);
  });

  it('updates keep id and createdAt', async () => {
    const d = fresh(); open.push(d);
    const item = await addItem({ type: 'book', title: 'Dune' }, d);
    const updated = await updateItem(item.id, { type: 'book', title: 'Dune Messiah', rating: 4 }, d);
    expect(updated.id).toBe(item.id);
    expect(updated.createdAt).toBe(item.createdAt);
    expect((await d.items.get(item.id))?.title).toBe('Dune Messiah');
  });

  it('lists deleted items and only purges deleted ones', async () => {
    const d = fresh(); open.push(d);
    const a = await addItem({ type: 'book', title: 'Keep' }, d);
    const b = await addItem({ type: 'book', title: 'Gone' }, d);
    await expect(purgeItem(a.id, d)).rejects.toThrow();
    await softDelete(b.id, d);
    expect((await listDeleted(d)).map((i) => i.title)).toEqual(['Gone']);
    await purgeItem(b.id, d);
    expect(await d.items.count()).toBe(1);
  });

  it('purges items deleted more than 30 days ago', async () => {
    const d = fresh(); open.push(d);
    const old = await addItem({ type: 'book', title: 'Old' }, d);
    const recent = await addItem({ type: 'book', title: 'Recent' }, d);
    const now = Date.now();
    await d.items.update(old.id, { deletedAt: now - 31 * 86_400_000 });
    await d.items.update(recent.id, { deletedAt: now - 2 * 86_400_000 });
    expect(await purgeExpired(now, d)).toBe(1);
    expect((await listDeleted(d)).map((i) => i.title)).toEqual(['Recent']);
  });

  it('imports all or nothing, validating again', async () => {
    const d = fresh(); open.push(d);
    const ok = { id: crypto.randomUUID(), type: 'book' as const, title: 'A', status: 'finished' as const, dateFinished: '2026-01-01', tags: [], createdAt: 1, updatedAt: 1 };
    const bad = { ...ok, id: crypto.randomUUID(), title: '' };
    await expect(importItems([ok, bad], d)).rejects.toBeInstanceOf(ValidationError);
    expect(await d.items.count()).toBe(0);
    expect(await importItems([ok], d)).toBe(1);
  });
});

import { addJournalEntry, getItem, removeJournalEntry, restoreJournalEntry, setGenres } from './db';

describe('journal and categories', () => {
  it('adds, removes and restores notes, and editing keeps them', async () => {
    const d = fresh(); open.push(d);
    const item = await addItem({ type: 'book', title: 'Dune', status: 'in_progress' }, d);
    await addJournalEntry(item.id, { kind: 'quote', text: '  Fear is the mind-killer. ', place: 'p. 8' }, d);
    await addJournalEntry(item.id, { kind: 'note', text: 'Slow start' }, d);
    let got = await getItem(item.id, d);
    expect(got?.journal?.map((e) => [e.kind, e.text, e.place])).toEqual([['quote', 'Fear is the mind-killer.', 'p. 8'], ['note', 'Slow start', undefined]]);

    await updateItem(item.id, { type: 'book', title: 'Dune', status: 'finished', pages: 412 }, d);
    got = await getItem(item.id, d);
    expect(got?.journal).toHaveLength(2);
    expect(got?.pages).toBe(412);

    const first = got!.journal![0]!;
    await removeJournalEntry(item.id, first.id, d);
    expect((await getItem(item.id, d))?.journal).toHaveLength(1);
    await restoreJournalEntry(item.id, first, d);
    expect((await getItem(item.id, d))?.journal?.[0]?.id).toBe(first.id);

    await expect(addJournalEntry(item.id, { kind: 'note', text: '   ' }, d)).rejects.toThrow();
  });

  it('sets categories in one go and skips empty ones', async () => {
    const d = fresh(); open.push(d);
    const a = await addItem({ type: 'book', title: 'A' }, d);
    const b = await addItem({ type: 'book', title: 'B' }, d);
    await setGenres(new Map([[a.id, 'Fantasy'], [b.id, '  ']]), d);
    expect((await getItem(a.id, d))?.genre).toBe('Fantasy');
    expect((await getItem(b.id, d))?.genre).toBeUndefined();
  });
});
