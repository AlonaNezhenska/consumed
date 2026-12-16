import { afterEach, describe, expect, it } from 'vitest';
import { readCsv } from './csv';
import { ConsumedDB, addToGroup, createGroup, fileAway, importItems, listGroups, listItems, replaceDetails, undoFileAway, undoReplace, updateItem } from './db';
import type { Item } from './model';
import { previewImport, toCSV } from './portability';

const NOW = Date.UTC(2026, 11, 16, 12);
const item = (over: Partial<Item> = {}): Item => ({
  id: crypto.randomUUID(), type: 'book', title: 'Dune', status: 'finished',
  dateFinished: '2026-12-01', tags: [], createdAt: NOW - 1000, updatedAt: NOW - 1000, ...over,
});
const preview = (text: string, mine: Item[]) => {
  const p = previewImport(text, mine, NOW);
  if (!p.ok) throw new Error(p.message);
  return p;
};
const HEAD = 'type,title,status,dateFinished,genre';

describe('reading a spreadsheet', () => {
  it('brings back exactly what was exported', () => {
    const items = [
      item({ title: '=cmd, "quoted"', creator: 'Ann, Bob', tags: ['slow burn', 'тег'], note: 'two\nlines', rating: 4, pages: 300, audiobook: true }),
      item({ type: 'series', title: '— Привет', animated: true, episodes: 12, genre: 'Sitcom' }),
    ];
    const p = preview(toCSV(items), []);
    expect(p.invalid).toBe(0);
    expect(p.fresh.map(({ id: _i, createdAt: _c, updatedAt: _u, ...r }) => r)).toEqual(items.map(({ id: _i, createdAt: _c, updatedAt: _u, ...r }) => r));
    const again = preview(toCSV(items), items);
    expect([again.fresh.length, again.changes.length, again.fills.length]).toEqual([0, 0, 0]);
  });

  it('reads semicolons and dates as spreadsheets rewrite them', () => {
    expect(readCsv('Type;Title;Status;DateFinished;Rating\r\nBook;Dune;In progress;6.12.2026;5\r\n')).toEqual([
      { type: 'book', title: 'Dune', status: 'in_progress', dateFinished: '2026-12-06', rating: 5 },
    ]);
  });

  it('refuses other files, and ones with damaged letters', () => {
    expect(previewImport('name,price\nx,1', []).ok).toBe(false);
    expect(previewImport(`${HEAD}\nbook,\uFFFD\uFFFD,finished,2026-12-01,Drama`, []).ok).toBe(false);
  });
});

describe('updating what you have', () => {
  it('offers what differs and leaves the rest alone', () => {
    const mine = [item({ genre: 'Romantasy' }), item({ title: 'Emma', genre: 'Classics' }), item({ title: 'New one' })];
    const p = preview(`${HEAD}\nbook,Dune,finished,2026-12-01,Space opera\nbook,Emma,finished,2026-12-01,\nbook,New one,finished,2026-12-01,Drama`, mine);
    expect(p.fresh).toEqual([]);
    expect(p.changes).toEqual([{ id: mine[0]!.id, title: 'Dune', key: 'genre', from: 'Romantasy', to: 'Space opera' }]);
    expect(p.fills).toEqual([{ id: mine[2]!.id, patch: { genre: 'Drama' } }]);
  });

  it('knows the same thing with another date, but not one you have twice', () => {
    const one = item();
    expect(preview(`${HEAD}\nbook,Dune,finished,2026-11-01,`, [one]).changes).toMatchObject([{ key: 'dateFinished', to: '2026-11-01' }]);
    expect(preview(`${HEAD}\nbook,Dune,finished,12/16/2026,Drama`, [{ ...one, genre: 'Fantasy' }]).changes).toMatchObject([{ key: 'genre' }]);
    const twice = [one, item({ dateFinished: '2020-01-01' })];
    expect(preview(`${HEAD}\nbook,Dune,finished,2026-11-01,`, twice).fresh).toHaveLength(1);
  });

  it('offers changes from a backup too', () => {
    const mine = item({ genre: 'Drama' });
    const file = JSON.stringify({ app: 'consumed', schemaVersion: 4, items: [{ ...mine, genre: 'Dark romance' }] });
    expect(preview(file, [mine]).changes).toMatchObject([{ key: 'genre', from: 'Drama', to: 'Dark romance' }]);
  });
});

describe('collections in a spreadsheet', () => {
  const group = (name: string, itemIds: string[]) => ({ id: crypto.randomUUID(), name, itemIds, createdAt: 1, updatedAt: 1 });

  it('go out and come back, and only real moves are offered', () => {
    const [a, b, c] = [item(), item({ title: 'Emma' }), item({ title: 'Ulysses' })];
    const csv = toCSV([a, b, c], [group('Desert', [a.id]), group('Balls', [b.id])]);
    expect(preview(csv, []).moves).toMatchObject([{ title: 'Dune', to: 'Desert', fresh: true }, { title: 'Emma', to: 'Balls', fresh: true }]);
    const p = previewImport(csv, [a, b, c], NOW, [group('desert', [a.id]), group('Austen', [b.id, c.id])]);
    expect(p.ok && p.moves).toEqual([{ id: b.id, title: 'Emma', from: 'Austen', to: 'Balls', fresh: false }]);
  });
});

describe('saving the updates', () => {
  const dbs: ConsumedDB[] = [];
  const fresh = () => {
    const d = new ConsumedDB(`csv-${crypto.randomUUID()}`);
    dbs.push(d);
    return d;
  };
  afterEach(async () => { for (const d of dbs.splice(0)) await d.delete(); });

  it('changes only what was chosen, and Undo keeps later edits', async () => {
    const d = fresh();
    const [a, b] = [item({ genre: 'Drama', note: 'mine', tags: ['x'] }), item({ title: 'Emma' })];
    await importItems([a, b], d);
    const done = await replaceDetails([{ id: a.id, key: 'genre', to: 'Space opera' }, { id: b.id, key: 'genre', to: 'Classics' }], d);
    expect((await d.items.get(a.id))).toMatchObject({ genre: 'Space opera', note: 'mine', tags: ['x'] });
    await updateItem(a.id, { ...(await d.items.get(a.id))!, genre: 'Horror' }, d);
    expect(await undoReplace(done, d)).toBe(1);
    expect((await d.items.get(a.id))?.genre).toBe('Horror');
    expect('genre' in (await d.items.get(b.id))!).toBe(false);
  });

  it('puts things in collections by name, and Undo puts them back', async () => {
    const d = fresh();
    const [a, b, c] = [item(), item({ title: 'Emma' }), item({ title: 'Ulysses' })];
    await importItems([a, b, c], d);
    await createGroup('Austen', [b.id], d);
    await createGroup('Long', [c.id], d);
    const state = async () => (await listGroups(d)).map((g) => [g.name, g.itemIds]).sort();
    const start = await state();
    const done = await fileAway([{ id: a.id, to: 'long' }, { id: b.id, to: 'New' }], d);
    expect(await state()).toEqual([['Long', [c.id, a.id]], ['New', [b.id]]]);
    await undoFileAway(done, d);
    expect(await state()).toEqual(start);

    // One you've changed since stays as you left it.
    const again = await fileAway([{ id: a.id, to: 'Sand' }], d);
    await new Promise((r) => setTimeout(r, 5));
    await addToGroup(again[0]!.after.id, [c.id], d);
    await undoFileAway(again, d);
    expect((await state()).find(([n]) => n === 'Sand')).toEqual(['Sand', [a.id, c.id]]);
  });

  it('saves nothing if one value is bad', async () => {
    const d = fresh();
    const [a, b] = [item(), item({ title: 'Emma' })];
    await importItems([a, b], d);
    await expect(replaceDetails([{ id: a.id, key: 'genre', to: 'Drama' }, { id: b.id, key: 'rating', to: 9 }], d)).rejects.toThrow();
    expect((await listItems(d)).some((i) => i.genre)).toBe(false);
  });
});
