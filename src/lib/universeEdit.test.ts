import { afterEach, describe, expect, it } from 'vitest';
import { ConsumedDB, addItem, linkItems, unlinkItems } from './db';
import { candidates, findUniverses, joinedTo, moveName, readNames, saveName, universeIdOf } from './universes';

// Node has no localStorage: a small in-memory one stands in.
const store = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
} as Storage;

let n = 0;
const open: ConsumedDB[] = [];
afterEach(async () => {
  for (const d of open.splice(0)) await d.delete();
  localStorage.clear();
});

describe('editing universes', () => {
  it('adds with a same-universe link and takes out by undoing the joins', async () => {
    const d = new ConsumedDB(`uni-${n++}`);
    open.push(d);
    const [a, b, c] = await Promise.all(['HIStory', 'HIStory2', 'HIStory3'].map((title) => addItem({ type: 'series', title, dateFinished: '2026-01-01' }, d)));
    await linkItems(b!.id, a!.id, 'same_universe', d);
    await linkItems(c!.id, a!.id, 'sequel', d);
    let all = await d.items.toArray();
    expect(findUniverses(all)[0]!.items).toHaveLength(3);

    const u = findUniverses(all)[0]!;
    const cNow = all.find((i) => i.id === c!.id)!;
    for (const other of joinedTo(cNow, u.items)) await unlinkItems(c!.id, other, d);
    all = await d.items.toArray();
    expect(findUniverses(all)[0]!.items.map((i) => i.title).sort()).toEqual(['HIStory', 'HIStory2']);
  });

  it('keeps the name when the id moves, and finds things to add', () => {
    saveName('b', 'Avatar');
    moveName('b', universeIdOf(['c', 'a', 'b']));
    expect(readNames()).toEqual({ a: 'Avatar' });
    const item = (id: string, title: string) => ({ id, title, type: 'series', status: 'finished', dateFinished: '2026-01-01', tags: [], createdAt: 0, updatedAt: 0 }) as never;
    const list = [item('1', 'The Legend of Korra'), item('2', 'Avatar: Seven Havens'), item('3', 'Korra and friends')];
    expect(candidates(list, new Set(['1']), 'korra').map((i: { title: string }) => i.title)).toEqual(['Korra and friends']);
    expect(candidates(list, new Set(), '')).toEqual([]);
  });
});
