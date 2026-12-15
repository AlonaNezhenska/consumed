import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A tiny in-memory stand-in for Supabase: tables of rows and a bucket of
 * covers, scoped to one user the way row level security would.
 */
const cloud = vi.hoisted(() => {
  const tables: Record<string, Map<string, Record<string, unknown>>> = { items: new Map(), groups: new Map() };
  const files = new Map<string, Blob>();
  const ok = <T>(data: T) => Promise.resolve({ data, error: null });
  const client = {
    from(name: string) {
      const t = tables[name]!;
      return {
        select: () => ({
          order: () => ({
            range: (a: number, b: number) => ok([...t.values()].sort((x, y) => String(x.id).localeCompare(String(y.id))).slice(a, b + 1)),
          }),
        }),
        upsert: (rows: Record<string, unknown>[]) => {
          for (const r of rows) t.set(String(r.id), structuredClone(r));
          return ok(null);
        },
        delete: () => ({ eq: () => (t.clear(), ok(null)) }),
      };
    },
    storage: {
      from: () => ({
        upload: (path: string, blob: Blob) => (files.set(path, blob), ok({ path })),
        download: (path: string) => ok(files.get(path) ?? null),
        remove: (paths: string[]) => (paths.forEach((p) => files.delete(p)), ok([])),
        list: () => ok([]),
      }),
    },
  };
  return { tables, files, client };
});

vi.mock('./account.svelte', () => ({
  account: { ready: true, email: 'me@example.com', userId: 'user-1' },
  cloudStatus: { state: 'idle', at: null },
  supabase: () => Promise.resolve(cloud.client),
}));

import { addItem, db, listDeleted, listItems, setCover, softDelete } from '../db';
import { cloudSync } from './cloudSync';

const png = () => new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])], { type: 'image/png' });

/** A new device: same account, empty library. */
async function newDevice() {
  await db.items.clear();
  await db.groups.clear();
}

describe('cloud sync', () => {
  beforeEach(async () => {
    cloud.tables.items!.clear();
    cloud.tables.groups!.clear();
    cloud.files.clear();
    await newDevice();
  });

  it('sends a library up and brings it, cover included, to another device', async () => {
    const dune = await addItem({ type: 'book', title: 'Dune', status: 'finished', dateFinished: '2026-01-01', genre: 'Science fiction' });
    await setCover(dune.id, png());
    const first = await cloudSync();
    expect(first.ok).toBe(true);
    expect(cloud.tables.items!.size).toBe(1);
    expect(cloud.files.has(`user-1/${dune.id}`)).toBe(true);
    // The row holds no cover itself, only its fingerprint.
    expect(JSON.stringify(cloud.tables.items!.get(dune.id)!.data)).not.toContain('data:image');

    await newDevice();
    const second = await cloudSync();
    expect(second.ok && second.result.added).toBe(1);
    const [back] = await listItems();
    expect(back?.title).toBe('Dune');
    expect(back?.genre).toBe('Science fiction');
    expect(back?.cover?.size).toBe(png().size);
  });

  it('keeps the newer change and carries deletions', async () => {
    const a = await addItem({ type: 'movie', title: 'Alien', status: 'finished', dateFinished: '2026-01-01' });
    await cloudSync();
    // Another device renamed it later.
    const row = cloud.tables.items!.get(a.id)!;
    cloud.tables.items!.set(a.id, { ...row, updated_at: a.updatedAt + 1, data: { ...(row.data as object), title: 'Aliens', updatedAt: a.updatedAt + 1 } });
    await cloudSync();
    expect((await listItems())[0]?.title).toBe('Aliens');

    await new Promise((r) => setTimeout(r, 5));
    await softDelete(a.id);
    await cloudSync();
    expect(cloud.tables.items!.get(a.id)!.deleted_at).toBeTypeOf('number');
    await newDevice();
    await cloudSync();
    expect(await listItems()).toHaveLength(0);
    expect(await listDeleted()).toHaveLength(1);
  });

  it('refuses rows that fail the usual checks instead of saving them', async () => {
    cloud.tables.items!.set('x', { id: 'x', updated_at: 1, cover_rev: null, data: { id: 'not-a-uuid', type: 'book', title: '<script>', evil: true } });
    const r = await cloudSync();
    expect(r.ok && r.result.invalid).toBeGreaterThan(0);
    expect(await listItems()).toHaveLength(0);
  });
});

describe('cloud sync keeps what it can’t fetch or read', () => {
  const store = new Map<string, string>();
  beforeEach(async () => {
    cloud.tables.items!.clear();
    cloud.tables.groups!.clear();
    cloud.files.clear();
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    await newDevice();
  });

  it('a cover that fails to download is neither lost online nor given up on', async () => {
    const dune = await addItem({ type: 'book', title: 'Dune', status: 'finished', dateFinished: '2026-01-01' });
    await setCover(dune.id, png());
    await cloudSync();
    const path = `user-1/${dune.id}`;
    const file = cloud.files.get(path)!;

    // A second device, while the cover can't be downloaded.
    await newDevice();
    cloud.files.delete(path);
    await cloudSync();
    expect((await listItems())[0]?.cover).toBeUndefined();
    cloud.files.set(path, file);

    // It changes the item before the cover has arrived.
    await new Promise((r) => setTimeout(r, 5));
    const { setStatus } = await import('../db');
    await setStatus(dune.id, { rating: 5 });
    await cloudSync();
    expect(cloud.files.has(path)).toBe(true);
    expect(cloud.tables.items!.get(dune.id)!.cover_rev).toBeTruthy();
    await cloudSync();
    const [back] = await listItems();
    expect(back?.cover?.size).toBe(png().size);
    expect(back?.rating).toBe(5);
  });

  it('stops, changing nothing, when another device saves a newer kind of data', async () => {
    await addItem({ type: 'book', title: 'Dune', status: 'finished', dateFinished: '2026-01-01' });
    cloud.tables.groups!.set('consumed-shared', { id: 'consumed-shared', updated_at: 1, data: { schemaVersion: 999 } });
    const r = await cloudSync();
    expect(r.ok).toBe(false);
    expect(cloud.tables.items!.size).toBe(0);
  });

  it('carries your own genres and universe names', async () => {
    const { addCustomGenre, loadCustomGenreList } = await import('../genres');
    const { saveName, readNames } = await import('../universes');
    addCustomGenre('Solarpunk', '#22aa55', 'Science fiction');
    saveName('abc', 'Arrakis');
    await cloudSync();
    store.clear();
    await cloudSync();
    expect(loadCustomGenreList()).toEqual([{ name: 'Solarpunk', color: '#22aa55', parent: 'Science fiction' }]);
    expect(readNames()).toEqual({ abc: 'Arrakis' });
  });
});
