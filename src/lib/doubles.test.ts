import { beforeEach, describe, expect, it } from 'vitest';
import { addItem, createGroup, db, linkItems, listGroups, listItems, listShownGroups, setStatus, softDelete } from './db';
import { findDoubles, tidyDoubles } from './doubles';
import { findUniverses } from './universes';

const add = (title: string, more: Record<string, unknown> = {}) => addItem({ type: 'series', title, status: 'finished', dateFinished: '2026-01-01', ...more } as never);

beforeEach(async () => {
  await db.items.clear();
  await db.groups.clear();
});

describe('things in the library twice', () => {
  it('joins two copies of a show into one universe, without the whole-show entry', async () => {
    // The older copy: the show with its seasons. The newer: the seasons joined to a spin-off.
    const show = await add('Star Tale');
    const old = [await add('Star Tale: Season 1'), await add('Star Tale: Season 2')];
    for (const s of old) await linkItems(s.id, show.id, 'part_of');
    const spin = await add('Star Tale: Moon Girl');
    const mine = [await add('Star Tale: Season 1', { dateFinished: '2026-02-02' }), await add('Star Tale: Season 2', { dateFinished: '2026-02-02' })];
    for (const s of mine) await linkItems(s.id, spin.id, 'same_universe');
    await setStatus(old[0]!.id, { rating: 5 });
    await createGroup('Star Tale', mine.map((i) => i.id));
    expect(findUniverses(await listItems())).toHaveLength(2);

    const found = findDoubles(await listItems(), await listGroups());
    expect(found).toHaveLength(3);
    expect(found.filter((d) => !d.keep).map((d) => d.extra.id)).toEqual([show.id]);
    const undo = await tidyDoubles(found);

    const left = await listItems();
    expect(left.map((i) => i.title).sort()).toEqual(['Star Tale: Moon Girl', 'Star Tale: Season 1', 'Star Tale: Season 2']);
    expect(left.find((i) => i.title.endsWith('1'))?.rating).toBe(5);
    const [universe, ...others] = findUniverses(left);
    expect(others).toEqual([]);
    expect(universe?.items).toHaveLength(3);
    expect((await listShownGroups())[0]?.itemIds.filter((id) => left.some((i) => i.id === id))).toHaveLength(2);
    expect(findDoubles(left)).toEqual([]);
    await undo();
    expect(await listItems()).toHaveLength(6);
  });

  it('leaves alone books by different authors, and shows you wrote about', async () => {
    await add('Home', { type: 'book', creator: 'A. One' });
    await add('Home', { type: 'book', creator: 'B. Two' });
    await add('Saga', { note: 'Loved it' });
    await add('Saga: Season 1');
    await add('Saga: Season 2');
    expect(findDoubles(await listItems())).toEqual([]);
  });

  it('a collection with one thing left isn’t shown, and comes back with its things', async () => {
    const a = await add('One');
    const b = await add('Two');
    await createGroup('Pair', [a.id, b.id]);
    expect(await listShownGroups()).toHaveLength(1);
    await softDelete(b.id);
    expect(await listShownGroups()).toHaveLength(0);
    expect(await listGroups()).toHaveLength(1);
  });
});
