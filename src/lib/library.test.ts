import { describe, expect, it } from 'vitest';
import type { Item } from './model';
import {
  applyFilters, daysLeft, emptyFilters, groupByMonth, highlight, isExpired, isFiltering,
  matchesQuery, snippet, yearsOf,
} from './library';

let n = 0;
const item = (over: Partial<Item>): Item => ({
  id: `id-${n++}`, type: 'book', title: 'Untitled', status: 'finished',
  dateFinished: '2026-12-01', tags: [], createdAt: 0, updatedAt: 0, ...over,
});

describe('groupByMonth', () => {
  it('groups consecutive items by month, keeping order', () => {
    const items = [
      item({ title: 'a', dateFinished: '2026-12-05' }),
      item({ title: 'b', dateFinished: '2026-12-01' }),
      item({ title: 'c', dateFinished: '2026-11-30' }),
      item({ title: 'd', dateFinished: '2025-11-02' }),
    ];
    const groups = groupByMonth(items);
    expect(groups.map((g) => g.key)).toEqual(['2026-12', '2026-11', '2025-11']);
    expect(groups[0]!.items.map((i) => i.title)).toEqual(['a', 'b']);
    expect(groups[0]!.label).toMatch(/2026/);
  });
});

describe('search', () => {
  const dune = item({ title: 'Dune', creator: 'Frank Herbert', note: 'Spice and sand worms', tags: ['sci-fi'] });
  it('matches title, creator, note and tags, ignoring case and accents', () => {
    expect(matchesQuery(dune, 'dune')).toBe(true);
    expect(matchesQuery(dune, 'HERBERT')).toBe(true);
    expect(matchesQuery(dune, 'worms')).toBe(true);
    expect(matchesQuery(dune, 'sci')).toBe(true);
    expect(matchesQuery(dune, 'tolkien')).toBe(false);
    expect(matchesQuery(item({ title: 'Pokémon' }), 'pokemon')).toBe(true);
  });

  it('finds words written in the notebook, also across highlights', () => {
    const page = { id: 'p', paper: 'dots', strokes: [], blocks: [{ id: 'b', kind: 'text', x: 0, y: 0, w: 50, r: 0, z: 1, font: 'hand', size: 2, pen: 'ink', runs: [{ t: 'Fear is the ' }, { t: 'mind', hl: 'pink' }, { t: '-killer' }] }] };
    const it = item({ title: 'Dune', notebook: [page] as never });
    expect(matchesQuery(it, 'the mind-killer')).toBe(true);
    expect(matchesQuery(it, 'dune fear')).toBe(true);
    expect(matchesQuery(it, 'spice')).toBe(false);
  });

  it('highlights matches as plain segments', () => {
    expect(highlight('Dune Messiah', 'mess')).toEqual([
      { text: 'Dune ', match: false },
      { text: 'Mess', match: true },
      { text: 'iah', match: false },
    ]);
    expect(highlight('Pokémon', 'kem')).toEqual([
      { text: 'Po', match: false },
      { text: 'kém', match: true },
      { text: 'on', match: false },
    ]);
    expect(highlight('<b>x</b>', 'b')).toEqual([
      { text: '<', match: false }, { text: 'b', match: true }, { text: '>x</', match: false },
      { text: 'b', match: true }, { text: '>', match: false },
    ]);
    expect(highlight('abc', '')).toEqual([{ text: 'abc', match: false }]);
  });

  it('makes a short snippet around a note match', () => {
    const long = 'x'.repeat(100) + ' the needle ' + 'y'.repeat(100);
    const s = snippet(long, 'needle')!;
    expect(s).toContain('needle');
    expect(s.startsWith('…')).toBe(true);
    expect(s.length).toBeLessThan(110);
    expect(snippet('abc', 'zzz')).toBeNull();
  });
});

describe('filters', () => {
  const items = [
    item({ title: 'Dune', type: 'book', dateFinished: '2026-03-01' }),
    item({ title: 'Arrival', type: 'movie', dateFinished: '2025-05-01', status: 'abandoned' }),
    item({ title: 'Severance', type: 'series', dateFinished: '2026-01-01', status: 'in_progress' }),
  ];
  const titles = (f: Partial<ReturnType<typeof emptyFilters>>) => applyFilters(items, { ...emptyFilters(), ...f }).map((i) => i.title);

  it('ORs within a group and ANDs across groups', () => {
    expect(titles({})).toEqual(['Dune', 'Arrival', 'Severance']);
    expect(titles({ types: ['book', 'movie'] })).toEqual(['Dune', 'Arrival']);
    expect(titles({ types: ['book', 'movie'], years: ['2026'] })).toEqual(['Dune']);
    expect(titles({ statuses: ['in_progress'] })).toEqual(['Severance']);
    expect(titles({ query: 'arr', years: ['2026'] })).toEqual([]);
  });

  it('knows when filtering and lists years newest first', () => {
    expect(isFiltering(emptyFilters())).toBe(false);
    expect(isFiltering({ ...emptyFilters(), query: '  ' })).toBe(false);
    expect(isFiltering({ ...emptyFilters(), years: ['2025'] })).toBe(true);
    expect(yearsOf(items)).toEqual(['2026', '2025']);
  });
});

describe('retention', () => {
  const DAY = 86_400_000;
  it('counts days left and expires after 30 days', () => {
    expect(daysLeft(0, 0)).toBe(30);
    expect(daysLeft(0, 29.5 * DAY)).toBe(1);
    expect(daysLeft(0, 40 * DAY)).toBe(0);
    expect(isExpired(0, 29 * DAY)).toBe(false);
    expect(isExpired(0, 30 * DAY)).toBe(true);
  });
});
