import { afterEach, describe, expect, it } from 'vitest';
import { ConsumedDB, ValidationError, addItem, listItems, restore, softDelete, updateItem } from './db';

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
});
