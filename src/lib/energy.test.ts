import { describe, expect, it } from 'vitest';
import type { Item } from './model';
import { TYPE_ENERGY_COLORS, computeEnergyMix } from './energy';

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: crypto.randomUUID(),
    type: 'book',
    title: 'Dune',
    status: 'finished',
    dateFinished: '2026-12-05',
    tags: [],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('energy color mix (M11)', () => {
  const now = new Date(2026, 11, 8); // 2026-12-08

  it('returns the eclipse empty state when nothing is logged', () => {
    const mix = computeEnergyMix([], now);
    expect(mix.empty).toBe(true);
    expect(mix.recentCount).toBe(0);
    expect(mix.slices).toEqual([]);
  });

  it('ignores soft-deleted items', () => {
    const mix = computeEnergyMix([makeItem({ deletedAt: 123 })], now);
    expect(mix.empty).toBe(true);
  });

  it('weights colors by items finished in the last 30 days', () => {
    const items: Item[] = [
      makeItem({ type: 'book', dateFinished: '2026-12-01' }),
      makeItem({ type: 'book', dateFinished: '2026-12-04' }),
      makeItem({ type: 'book', dateFinished: '2026-12-07' }),
      makeItem({ type: 'movie', dateFinished: '2026-12-06' }),
      // Older than 30 days — excluded when recent items exist
      makeItem({ type: 'series', dateFinished: '2026-09-01' }),
      makeItem({ type: 'series', dateFinished: '2026-09-02' }),
      makeItem({ type: 'series', dateFinished: '2026-09-03' }),
      makeItem({ type: 'series', dateFinished: '2026-09-04' }),
    ];

    const mix = computeEnergyMix(items, now);
    expect(mix.empty).toBe(false);
    expect(mix.recentCount).toBe(4);
    expect(mix.slices[0]?.type).toBe('book');
    expect(mix.slices[0]?.weight).toBeCloseTo(0.75);
    expect(mix.slices[1]?.type).toBe('movie');
    expect(mix.slices[1]?.weight).toBeCloseTo(0.25);
    expect(mix.colors[0]).toEqual(TYPE_ENERGY_COLORS.book.rgb);
    expect(mix.colors[1]).toEqual(TYPE_ENERGY_COLORS.movie.rgb);
    expect(mix.weights[0] + mix.weights[1] + mix.weights[2] + mix.weights[3]).toBeCloseTo(1);
  });

  it('turns red when recent items are movies', () => {
    const mix = computeEnergyMix([
      makeItem({ type: 'movie', dateFinished: '2026-12-05' }),
      makeItem({ type: 'movie', dateFinished: '2026-12-06' }),
    ], now);
    expect(mix.slices[0]?.type).toBe('movie');
    expect(mix.hexes[0]).toBe(TYPE_ENERGY_COLORS.movie.hex);
  });

  it('falls back to all active items when nothing was finished in the last 30 days', () => {
    const mix = computeEnergyMix([
      makeItem({ type: 'series', status: 'in_progress', dateFinished: '2026-05-01' }),
    ], now);
    expect(mix.empty).toBe(false);
    expect(mix.recentCount).toBe(0);
    expect(mix.totalCount).toBe(1);
    expect(mix.slices[0]?.type).toBe('series');
  });

  it('mixes by genre, with your own colours, and falls back to type without a genre', () => {
    const mix = computeEnergyMix(
      [
        makeItem({ genre: 'Fantasy', dateFinished: '2026-12-01' }),
        makeItem({ genre: 'fantasy', dateFinished: '2026-12-02' }),
        makeItem({ genre: 'Cozy', dateFinished: '2026-12-03' }),
        makeItem({ type: 'movie', dateFinished: '2026-12-04' }),
      ],
      now,
      (g) => (g === 'Cozy' ? '#112233' : '#7c3aed'),
    );
    expect(mix.slices.map((s) => s.label)).toEqual(['Fantasy', 'Cozy', 'Movie']);
    expect(mix.slices[1]!.hex).toBe('#112233');
    expect(mix.slices[2]!.type).toBe('movie');
  });
});
