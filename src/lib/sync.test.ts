import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { ConsumedDB, applySync, listDeleted, listItems } from './db';
import type { Item } from './model';
import { describeSync, mergeLibraries, parseSyncFile, toSyncFile } from './sync';

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: crypto.randomUUID(),
    type: 'book',
    title: 'Dune',
    creator: 'Frank Herbert',
    status: 'finished',
    dateFinished: '2026-12-01',
    tags: ['sci-fi'],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('two-way file sync (M10)', () => {
  it('round-trips active and soft-deleted items through toSyncFile and parseSyncFile', async () => {
    const now = new Date('2026-12-08T12:00:00Z');
    const active = makeItem({ title: 'Active Book', updatedAt: now.getTime() - 1000 });
    const deleted = makeItem({
      title: 'Deleted Book',
      updatedAt: now.getTime() - 500,
      deletedAt: now.getTime() - 500,
    });
    const file = await toSyncFile([active, deleted], now);
    expect(file.app).toBe('consumed');
    expect(file.items).toHaveLength(2);

    const parsed = parseSyncFile(JSON.stringify(file), now.getTime());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.invalid).toBe(0);
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items.find((i) => i.id === deleted.id)?.deletedAt).toBe(deleted.deletedAt);
  });

  it('treats an empty file as an empty sync library and rejects hostile files', () => {
    const empty = parseSyncFile('   ');
    expect(empty).toEqual({ ok: true, items: [], invalid: 0, groups: [] });

    const bad = parseSyncFile('{"app":"other","items":[]}');
    expect(bad.ok).toBe(false);

    const future = parseSyncFile('{"app":"consumed","schemaVersion":999,"items":[]}');
    expect(future.ok).toBe(false);

    const hostile = parseSyncFile(
      JSON.stringify({
        app: 'consumed',
        schemaVersion: 2,
        items: [{ id: crypto.randomUUID(), type: 'book', title: 'Bad', status: 'finished', dateFinished: '2026-12-01', extraField: 'nope' }],
      }),
    );
    expect(hostile.ok).toBe(true);
    if (hostile.ok) {
      expect(hostile.items).toHaveLength(0);
      expect(hostile.invalid).toBe(1);
    }
  });

  it('merges last-write-wins, propagates soft-deletes, and avoids duplicates', () => {
    const t0 = 1_700_000_000_000;
    const sharedId = crypto.randomUUID();
    const deleteId = crypto.randomUUID();
    const localOnlyId = crypto.randomUUID();
    const remoteOnlyId = crypto.randomUUID();

    const local: Item[] = [
      makeItem({ id: sharedId, title: 'Old Title', updatedAt: t0 + 100 }),
      makeItem({ id: deleteId, title: 'To Be Deleted', updatedAt: t0 + 100 }),
      makeItem({ id: localOnlyId, title: 'Local Only', updatedAt: t0 + 200 }),
    ];

    const remote: Item[] = [
      makeItem({ id: sharedId, title: 'Newer Title', updatedAt: t0 + 500 }),
      makeItem({ id: deleteId, title: 'To Be Deleted', updatedAt: t0 + 600, deletedAt: t0 + 600 }),
      makeItem({ id: remoteOnlyId, title: 'Remote Only', dateFinished: '2026-12-02', updatedAt: t0 + 300 }),
    ];

    const res = mergeLibraries(local, remote, 0, t0 + 1000);
    expect(res.added).toBe(1);
    expect(res.updated).toBe(1);
    expect(res.deleted).toBe(1);
    expect(res.pushed).toBe(1);
    expect(res.remoteChanged).toBe(true);
    expect(res.toSave).toHaveLength(3);
    expect(res.merged.find((i) => i.id === sharedId)?.title).toBe('Newer Title');
    expect(res.merged.find((i) => i.id === deleteId)?.deletedAt).toBe(t0 + 600);
    expect(describeSync(res)).toBe('1 added, 1 updated, 1 deleted, 1 sent to sync file');
  });

  it('keeps local version when local updatedAt is newer than remote', () => {
    const t0 = 1_700_000_000_000;
    const id = crypto.randomUUID();
    const local = [makeItem({ id, title: 'Local Newer', updatedAt: t0 + 900 })];
    const remote = [makeItem({ id, title: 'Remote Older', updatedAt: t0 + 100 })];

    const res = mergeLibraries(local, remote, 0, t0 + 1000);
    expect(res.added).toBe(0);
    expect(res.updated).toBe(0);
    expect(res.pushed).toBe(1);
    expect(res.toSave).toHaveLength(0);
    expect(res.merged[0]?.title).toBe('Local Newer');
  });

  it('applies synced changes atomically to IndexedDB', async () => {
    const testDb = new ConsumedDB(`sync-test-${crypto.randomUUID()}`);
    const t0 = Date.now();
    const a = makeItem({ title: 'Synced Book', updatedAt: t0 });
    const b = makeItem({ title: 'Synced Delete', updatedAt: t0, deletedAt: t0 });

    await applySync([a, b], testDb);
    const active = await listItems(testDb);
    const deleted = await listDeleted(testDb);
    expect(active.map((i) => i.title)).toEqual(['Synced Book']);
    expect(deleted.map((i) => i.title)).toEqual(['Synced Delete']);
    await testDb.delete();
  });
});

describe('the same thing added on two devices', () => {
  it('becomes one, and links and collections follow it', async () => {
    const { mergeLibraries: merge, realias } = await import('./sync');
    const mine = makeItem({ title: 'Dune', updatedAt: 10 });
    const theirs = makeItem({ title: 'Dune', updatedAt: 20, rating: 5 });
    const sequel = makeItem({ title: 'Dune Messiah', links: [{ to: theirs.id, kind: 'prequel' }] });
    theirs.links = [{ to: sequel.id, kind: 'sequel' }];
    const r = merge([mine], [theirs, sequel]);
    expect(r.merged).toHaveLength(2);
    const dune = r.merged.find((i) => i.id === mine.id)!;
    expect(dune.rating).toBe(5);
    expect(dune.links).toEqual([{ to: sequel.id, kind: 'sequel' }]);
    expect(r.merged.find((i) => i.id === sequel.id)!.links).toEqual([{ to: mine.id, kind: 'prequel' }]);
    const [g] = realias([{ id: 'g', name: 'Dune', itemIds: [theirs.id, sequel.id], createdAt: 1, updatedAt: 1 }], r.aliases);
    expect(g!.itemIds).toEqual([mine.id, sequel.id]);
  });
});
