import { afterEach, describe, expect, it } from 'vitest';
import { ConsumedDB, addItem, setSeasons, updateItem } from './db';
import { draftFromItem, draftToInput } from './draft';
import { cleanSeasons, nextUp, progressOf, seasonNumber, toggleEpisode, toggleSeason, watchedUpTo } from './episodes';
import { validateItem, type Item } from './model';
import { findUniverses } from './universes';
import { toSyncFile, parseSyncFile } from './sync';

let n = 0;
const open: ConsumedDB[] = [];
const fresh = () => {
  const d = new ConsumedDB(`eps-${n++}`);
  open.push(d);
  return d;
};
afterEach(async () => {
  for (const d of open.splice(0)) await d.delete();
});

describe('episodes', () => {
  const two = [{ n: 1, episodes: 3, watched: [] }, { n: 2, episodes: 2, watched: [] }];

  it('ticks episodes off, finds what is next and catches up', () => {
    let s = toggleEpisode(two, 1, 1);
    expect(nextUp(s)).toMatchObject({ season: { n: 1 }, episode: 2 });
    s = watchedUpTo(s, 2, 1);
    expect(s.map((x) => x.watched)).toEqual([[1, 2, 3], [1]]);
    expect(progressOf(s)).toEqual({ watched: 4, total: 5 });
    s = toggleSeason(s, 2);
    expect(nextUp(s)).toBeNull();
    s = toggleSeason(s, 2);
    expect(s[1]!.watched).toEqual([]);
  });

  it('only keeps sensible seasons', () => {
    expect(cleanSeasons('x')).toBeUndefined();
    expect(cleanSeasons([{ n: 1, episodes: 2, watched: [1, 1, 5, -1, 'a'] }, { n: 1, episodes: 9, watched: [] }, { n: -2, episodes: 1 }, { n: 0, episodes: 1, watched: [] }, { n: 3, episodes: 0 }]))
      .toEqual([{ n: 1, episodes: 2, watched: [1] }, { n: 0, episodes: 1, watched: [] }]);
    expect(seasonNumber('Adventure Time: Season 5')).toBe(5);
    expect(seasonNumber('Specials')).toBe(0);
    expect(seasonNumber('Dune')).toBeNull();
  });

  it('keeps seasons on the item, counts episodes seen and survives editing and sync', async () => {
    const d = fresh();
    const show = await addItem({ type: 'series', title: 'Ooo', status: 'in_progress', dateFinished: '2026-01-01', minutes: 11 }, d);
    const saved = (await setSeasons(show.id, toggleEpisode(two, 1, 2), d))!;
    expect(saved.episodes).toBe(1);
    expect(saved.seasons?.[0]?.watched).toEqual([2]);
    // Editing in the form doesn't drop them.
    const edited = await updateItem(show.id, draftToInput({ ...draftFromItem(saved), title: 'Ooo!' }), d);
    expect(edited.seasons?.[0]?.watched).toEqual([2]);
    const file = await toSyncFile([edited], new Date());
    const back = parseSyncFile(JSON.stringify(file));
    expect(back.ok && back.items[0]?.seasons?.[0]?.watched).toEqual([2]);
  });
});

describe('moods and revisiting', () => {
  it('keeps known moods only, and revisiting counts as done', () => {
    const r = validateItem({ type: 'book', title: 'Dune', status: 'revisiting', moods: ['cozy', 'cozy', 'evil', 'dark', 'sad', 'tense', 'weird', 'funny'] });
    expect(r.ok && r.value.status).toBe('revisiting');
    expect(r.ok && r.value.moods).toEqual(['cozy', 'dark', 'sad', 'tense', 'weird']);
    expect(validateItem({ type: 'book', title: 'x', status: 'nope' }).ok).toBe(false);
  });
});

describe('universes', () => {
  const item = (id: string, title: string, links: Item['links'] = [], released?: string): Item => ({
    id, type: 'series', title, status: 'finished', dateFinished: '2026-01-01', tags: [], createdAt: 1, updatedAt: 1,
    ...(links ? { links } : {}), ...(released ? { meta: { released } as Item['meta'] } : {}),
  });

  it('gathers things joined by links, in release order, and leaves "related" alone', () => {
    const list = [
      item('c', 'Adventure Time: Fionna and Cake', [{ to: 'a', kind: 'spinoff' }], '2023'),
      item('a', 'Adventure Time', [{ to: 'b', kind: 'sequel' }], '2010'),
      item('b', 'Adventure Time: Distant Lands', [], '2020'),
      item('d', 'Dune', [{ to: 'a', kind: 'related' }]),
      item('e', 'Steven Universe'),
    ];
    const u = findUniverses(list);
    expect(u).toHaveLength(1);
    expect(u[0]!.name).toBe('Adventure Time');
    expect(u[0]!.items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(findUniverses(list, { a: 'Ooo' })[0]!.name).toBe('Ooo');
  });
});
