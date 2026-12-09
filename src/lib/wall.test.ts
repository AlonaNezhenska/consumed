import { describe, expect, it } from 'vitest';
import type { Item } from './model';
import { computeVisibleWallCards, getWallMetrics } from './wall';

function makeItems(n: number): Item[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    type: i % 2 === 0 ? 'book' : 'movie',
    title: `Item ${i + 1}`,
    status: 'finished',
    dateFinished: '2026-12-01',
    tags: [],
    createdAt: i,
    updatedAt: i,
  }));
}

describe('curved home wall (M13)', () => {
  it('virtualizes 500 items so only the visible window is rendered', () => {
    const items = makeItems(500);
    const visible = computeVisibleWallCards(items, 0, 0, 390, 844);
    expect(visible.length).toBeGreaterThan(6);
    expect(visible.length).toBeLessThan(36);

    const metrics = getWallMetrics(500, 390, 844);
    const midVisible = computeVisibleWallCards(items, metrics.maxScrollY / 2, 0, 390, 844);
    expect(midVisible.length).toBeGreaterThan(6);
    expect(midVisible.length).toBeLessThan(36);
    expect(midVisible[0]!.index).toBeGreaterThan(100);
  });

  it('pushes cards around the central energy orb and bends them in 3D', () => {
    const items = makeItems(12);
    const visible = computeVisibleWallCards(items, 0, 0, 800, 700, 110);
    for (const c of visible) {
      expect(Math.hypot(c.x, c.y)).toBeGreaterThan(95);
      expect(Math.abs(c.rotateY)).toBeLessThanOrEqual(35);
      expect(c.scale).toBeGreaterThan(0.5);
    }
  });

  it('works like a fish-eye: cards grow and tilt towards the edges', () => {
    const items = makeItems(200);
    const visible = computeVisibleWallCards(items, 600, 0, 390, 844, 90);
    const byDist = [...visible].sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
    const inner = byDist[0]!;
    const outer = byDist[byDist.length - 1]!;
    expect(outer.scale).toBeGreaterThan(inner.scale);
    expect(Math.abs(outer.rotate)).toBeGreaterThan(Math.abs(inner.rotate));
  });

  it('returns an empty list when there are no items', () => {
    expect(computeVisibleWallCards([], 0, 0, 390, 844)).toEqual([]);
  });
});
