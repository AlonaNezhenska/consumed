import { describe, expect, it } from 'vitest';
import type { Item } from './model';
import {
  countsByMonth, countsByType, dayMap, monthGrid, monthRecap, onThisDay, recapMonths, topCreators, topTags, yearsWithData,
} from './insights';

const item = (over: Partial<Item>): Item => ({
  id: crypto.randomUUID(), type: 'book', title: 'T', status: 'finished', dateFinished: '2026-11-03',
  tags: [], createdAt: 0, updatedAt: 0, ...over,
});

const items = [
  item({ title: 'Dune', dateFinished: '2026-11-03', tags: ['sci-fi'], creator: 'Herbert' }),
  item({ title: 'Children of Dune', dateFinished: '2026-11-20', tags: ['Sci-Fi'], creator: 'Herbert' }),
  item({ title: 'Arrival', type: 'movie', dateFinished: '2026-11-03', tags: ['sci-fi'] }),
  item({ title: 'Paused', type: 'movie', dateFinished: '2026-11-05', status: 'in_progress' }),
  item({ title: 'Gone', dateFinished: '2026-11-06', deletedAt: 1 }),
  item({ title: 'Piranesi', dateFinished: '2025-12-07' }),
];

describe('year view', () => {
  it('maps finished items to days', () => {
    const map = dayMap(items, 2026);
    expect(map.get('2026-11-03')?.map((i) => i.title)).toEqual(['Dune', 'Arrival']);
    expect(map.has('2026-11-05')).toBe(false); // not finished
    expect(map.has('2026-11-06')).toBe(false); // deleted
    expect(yearsWithData(items, 2027)).toEqual([2027, 2026, 2025]);
  });

  it('lays out a month Monday first', () => {
    const weeks = monthGrid(2026, 12); // 1 Dec 2026 is a Tuesday
    expect(weeks[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
  });
});

describe('stats', () => {
  it('counts by type, month, tags and creators', () => {
    const y = items.filter((i) => i.status === 'finished' && !i.deletedAt && i.dateFinished.startsWith('2026'));
    expect(countsByType(y)).toEqual([{ type: 'book', count: 2 }, { type: 'movie', count: 1 }]);
    expect(countsByMonth(y)[10]).toBe(3);
    expect(topTags(y)).toEqual([{ name: 'sci-fi', count: 3 }]);
    expect(topCreators(y)).toEqual([{ name: 'Herbert', count: 2 }]);
  });
});

describe('recap', () => {
  it('writes a short sentence', () => {
    const r = monthRecap(items, '2026-11');
    expect(r.total).toBe(3);
    expect(r.sentence).toMatch(/^November: 2 books, 1 film, mostly sci-fi\.$/);
    expect(monthRecap(items, '2026-02').sentence).toMatch(/quiet month/);
    expect(recapMonths(items)).toEqual(['2026-11', '2025-12']);
  });
});

describe('on this day', () => {
  it('finds the same day in earlier years only', () => {
    expect(onThisDay(items, '2026-12-07').map((x) => [x.yearsAgo, x.item.title])).toEqual([[1, 'Piranesi']]);
    expect(onThisDay(items, '2025-12-07')).toEqual([]);
  });
});

import { bigNumber, hoursText, totals } from './insights';

describe('words and hours', () => {
  const mk = (over: Partial<Item>): Item => ({
    id: crypto.randomUUID(), type: 'book', title: 'x', status: 'finished', dateFinished: '2026-01-01', tags: [], createdAt: 0, updatedAt: 0, ...over,
  });
  const lib = [
    mk({ pages: 400 }),
    mk({ words: 50_000, audiobook: true }),
    mk({ type: 'fanfiction', words: 120_000 }),
    mk({}),
    mk({ type: 'movie', minutes: 130 }),
    mk({ type: 'series', minutes: 50, episodes: 10 }),
    mk({ type: 'movie', minutes: 90, status: 'in_progress' }),
  ];

  it('counts words from pages, word counts and audiobooks', () => {
    const t = totals(lib);
    expect(t.words).toBe(400 * 250 + 50_000 + 120_000);
    expect(t.unmeasured).toBe(1);
    expect(t.audiobooks).toBe(1);
    expect(totals(lib, false).words).toBe(400 * 250 + 120_000);
  });

  it('counts watched time for finished films and series only', () => {
    expect(totals(lib).minutes).toBe(130 + 500);
    expect(hoursText(630)).toBe('10 h 30 min');
    expect(hoursText(45)).toBe('45 min');
    expect(bigNumber(1_250_000)).toMatch(/^1[.,]3 million$/);
  });
});
