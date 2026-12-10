import { describe, expect, it, vi } from 'vitest';
import type { Item } from './model';
import { buildWidgetSnapshot, postWidgetSnapshot, validateWidgetSnapshot } from './widget';

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: crypto.randomUUID(),
    type: 'book',
    title: 'Dune',
    creator: 'Frank Herbert',
    status: 'finished',
    dateFinished: '2026-12-05',
    tags: [],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('widget snapshot', () => {
  const now = new Date(2026, 11, 8, 12, 0, 0); // 2026-12-08 local

  it('summarises current month, year, in-progress and latest finished items', () => {
    const items: Item[] = [
      makeItem({ title: 'Dune', dateFinished: '2026-12-05', updatedAt: 100 }),
      makeItem({ title: 'Arrival', type: 'movie', creator: 'Denis Villeneuve', dateFinished: '2026-12-07', updatedAt: 200 }),
      makeItem({ title: 'Older book', dateFinished: '2026-08-10', updatedAt: 50 }),
      makeItem({ title: 'Last year', dateFinished: '2025-12-01', updatedAt: 10 }),
      makeItem({ title: 'Currently Reading A', status: 'in_progress', updatedAt: 300 }),
      makeItem({ title: 'Currently Reading B', status: 'in_progress', updatedAt: 500 }),
      makeItem({ title: 'Deleted item', dateFinished: '2026-12-06', deletedAt: 999 }),
    ];

    const snap = buildWidgetSnapshot(items, now);
    expect(snap.monthLabel).toBe('December');
    expect(snap.monthCount).toBe(2);
    expect(snap.yearCount).toBe(3);
    expect(snap.summary).toBe('December: 2 items');
    expect(snap.inProgress.map((i) => i.title)).toEqual(['Currently Reading B', 'Currently Reading A']);
    expect(snap.latestFinished?.title).toBe('Arrival');
    expect(validateWidgetSnapshot(snap)).not.toBeNull();
  });

  it('caps in-progress items at 3 and handles empty months cleanly', () => {
    const items: Item[] = [
      makeItem({ title: 'One', status: 'in_progress', updatedAt: 1 }),
      makeItem({ title: 'Two', status: 'in_progress', updatedAt: 2 }),
      makeItem({ title: 'Three', status: 'in_progress', updatedAt: 3 }),
      makeItem({ title: 'Four', status: 'in_progress', updatedAt: 4 }),
    ];
    const snap = buildWidgetSnapshot(items, now);
    expect(snap.monthCount).toBe(0);
    expect(snap.summary).toBe('Nothing finished in December yet');
    expect(snap.inProgress.map((i) => i.title)).toEqual(['Four', 'Three', 'Two']);
    expect(snap.latestFinished).toBeNull();
  });

  it('rejects malformed snapshots', () => {
    expect(validateWidgetSnapshot(null)).toBeNull();
    expect(validateWidgetSnapshot({ version: 99 })).toBeNull();
    const snap = buildWidgetSnapshot([makeItem()], now);
    expect(validateWidgetSnapshot({ ...snap, monthCount: -1 })).toBeNull();
    expect(validateWidgetSnapshot({ ...snap, inProgress: [{ id: '', title: 'Bad', type: 'book', icon: '📖', dateFinished: '2026-12-01' }] })).toBeNull();
  });

  it('posts snapshot to ReactNativeWebView when available', () => {
    const postMessage = vi.fn();
    const prev = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      value: { ReactNativeWebView: { postMessage } },
      configurable: true,
    });
    try {
      const snap = postWidgetSnapshot([makeItem({ dateFinished: '2026-12-02' })], now);
      expect(postMessage).toHaveBeenCalledTimes(1);
      const sent = JSON.parse(postMessage.mock.calls[0]![0] as string);
      expect(sent.type).toBe('consumed:widget');
      expect(sent.snapshot).toEqual(snap);
    } finally {
      Object.defineProperty(globalThis, 'window', { value: prev, configurable: true });
    }
  });
});
