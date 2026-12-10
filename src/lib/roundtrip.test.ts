import { afterEach, describe, expect, it } from 'vitest';
import { ConsumedDB, addItem, importItems, listItems, SCHEMA_VERSION } from './db';
import { previewImport, toExport } from './portability';

let n = 0;
const dbs: ConsumedDB[] = [];
const fresh = () => {
  const d = new ConsumedDB(`rt-${n++}`);
  dbs.push(d);
  return d;
};
afterEach(async () => {
  for (const d of dbs.splice(0)) await d.delete();
});

describe('export → import round trip', () => {
  it('gives identical data', async () => {
    const a = fresh();
    await addItem({ type: 'book', title: 'Dune', creator: 'Frank Herbert', rating: 5, tags: ['sci-fi', 'classic'], note: 'Line one\nLine two', dateFinished: '2026-01-02' }, a);
    await addItem({ type: 'movie', title: 'Arrival', status: 'abandoned', dateFinished: '2025-06-30' }, a);
    await addItem({ type: 'podcast', title: 'Émission «spéciale» 🎧', status: 'in_progress' }, a);
    const before = await listItems(a);

    const text = JSON.stringify(toExport(before));
    const b = fresh();
    const preview = previewImport(text, []);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.invalid).toBe(0);
    await importItems(preview.fresh, b);

    expect(await listItems(b)).toEqual(before);
  });
});

describe('schema and migrations', () => {
  it('opens at the current schema version', async () => {
    const d = fresh();
    await d.open();
    // Dexie stores version n as n * 10 internally; verno is the declared one.
    expect(d.verno).toBe(SCHEMA_VERSION);
  });

  it('reads data written by an older copy of the app (raw IndexedDB, version 1)', async () => {
    const name = `raw-${n++}`;
    // What version 1 of the app wrote, without going through Dexie.
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(name, 10);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore('items', { keyPath: 'id' });
        for (const idx of ['type', 'status', 'dateFinished', 'updatedAt', 'deletedAt']) store.createIndex(idx, idx);
        store.createIndex('tags', 'tags', { multiEntry: true });
        store.put({ id: 'a1', type: 'book', title: 'Old', status: 'finished', dateFinished: '2024-01-01', tags: [], createdAt: 1, updatedAt: 1 });
      };
      req.onsuccess = () => { req.result.close(); resolve(); };
      req.onerror = () => reject(req.error);
    });
    const d = new ConsumedDB(name);
    dbs.push(d);
    expect((await listItems(d)).map((i) => i.title)).toEqual(['Old']);
  });

  // When SCHEMA_VERSION goes to 2, add a test here that writes version-1
  // data, opens with the new ConsumedDB, and checks the upgrade() result.
  // See docs/DATA_MODEL.md.
});
