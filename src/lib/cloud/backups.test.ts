import { beforeEach, describe, expect, it, vi } from 'vitest';

const cloud = vi.hoisted(() => {
  const files = new Map<string, Blob>();
  const client = {
    storage: {
      from: (bucket: string) => ({
        upload: async (p: string, b: Blob, o: { upsert: boolean }) => {
          if (files.has(`${bucket}/${p}`) && !o.upsert) return { data: null, error: { message: 'exists' } };
          files.set(`${bucket}/${p}`, b);
          return { data: {}, error: null };
        },
        download: async (p: string) => ({ data: files.get(`${bucket}/${p}`) ?? null, error: null }),
        remove: async (ps: string[]) => (ps.forEach((p) => files.delete(`${bucket}/${p}`)), { data: [], error: null }),
        list: async (uid: string) => ({ data: [...files.keys()].filter((k) => k.startsWith(`${bucket}/${uid}/`)).map((k) => ({ name: k.split('/')[2]! })), error: null }),
      }),
    },
  };
  return { files, client };
});
vi.mock('./account.svelte', () => ({ account: { userId: 'u1' }, supabase: () => Promise.resolve(cloud.client) }));

import { addItem, createGroup, db, listGroups, listItems, setCover, setStatus, softDelete } from '../db';
import { defaultState, loadDecor, makePiece, addPiece, parseState, saveDecor, setDecorAt } from '../decor/store';
import { KEEP_DAYS, dailyBackup, listBackups, openBackup, restoreBackup, toPrune } from './backups';
import { syncDecor } from './decorSync';

const store = new Map<string, string>();
const png = () => new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])], { type: 'image/png' });
const book = (title: string) => addItem({ type: 'book', title, status: 'finished', dateFinished: '2026-01-01' });
const pause = () => new Promise((r) => setTimeout(r, 5));

beforeEach(async () => {
  store.clear();
  cloud.files.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  await db.items.clear();
  await db.groups.clear();
});

describe('daily backups online', () => {
  it('makes one a day, never of an empty library', async () => {
    expect(await dailyBackup()).toEqual({ ok: true, made: false });
    expect(cloud.files.size).toBe(0);
    await book('Dune');
    expect(await dailyBackup()).toEqual({ ok: true, made: true });
    expect(await dailyBackup()).toEqual({ ok: true, made: false });
    expect(await listBackups()).toHaveLength(1);
  });

  it('keeps the latest days and the first of every month', () => {
    const names = Array.from({ length: 80 }, (_, i) => `${new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10)}.json`);
    const gone = new Set(toPrune([...names, 'something-else.txt']));
    const kept = names.filter((n) => !gone.has(n));
    expect(kept.slice(-KEEP_DAYS)).toEqual(names.slice(-KEEP_DAYS));
    expect(kept).toEqual(expect.arrayContaining(['2026-01-05.json', '2026-02-01.json', '2026-03-01.json']));
    expect(gone.has('something-else.txt')).toBe(false);
    expect(kept).toHaveLength(KEEP_DAYS + 3);
  });

  it('brings back a wiped library, with covers and collections, and keeps what came later', async () => {
    const a = await book('Dune');
    const b = await book('Emma');
    await setCover(a.id, png());
    cloud.files.set(`covers/u1/${a.id}`, png());
    await createGroup('Both', [a.id, b.id]);
    await dailyBackup();
    await db.items.clear();
    await db.groups.clear();
    await book('Later');
    const snap = (await openBackup((await listBackups())![0]!))!;
    expect(await restoreBackup(snap, false)).toBe(2);
    const items = await listItems();
    expect(items.map((i) => i.title).sort()).toEqual(['Dune', 'Emma', 'Later']);
    expect(items.find((i) => i.id === a.id)?.cover?.size).toBe(png().size);
    expect((await listGroups())[0]?.itemIds.sort()).toEqual([a.id, b.id].sort());
  });

  it('brings back deleted things, and undoes later changes only when asked', async () => {
    const a = await book('Dune');
    const b = await book('Emma');
    await dailyBackup();
    await pause();
    await setStatus(a.id, { rating: 1 });
    await softDelete(b.id);
    const snap = (await openBackup((await listBackups())![0]!))!;
    await restoreBackup(snap, false);
    expect((await listItems()).find((i) => i.id === a.id)?.rating).toBe(1);
    expect(await listItems()).toHaveLength(2);
    const before = (await listItems()).find((i) => i.id === a.id)!.updatedAt;
    await restoreBackup(snap, true);
    const now = (await listItems()).find((i) => i.id === a.id)!;
    expect(now.rating).toBeUndefined();
    expect(now.updatedAt).toBeGreaterThan(before);
  });
});

describe('shelf decorations online', () => {
  const decorated = (shelf: string) => {
    const s = defaultState();
    const kind = ['candle', 'plant', 'cat', 'globe', 'lamp', 'fern'].find((k) => makePiece(k));
    s.layouts['My shelves']!.shelfThemes[shelf] = 'forest';
    if (kind) addPiece(s, shelf, makePiece(kind)!);
    return s;
  };

  it('a new device takes them and sends nothing', () => {
    saveDecor(defaultState());
    const row = { at: 500, state: decorated('genre:Horror') };
    expect(syncDecor(row)).toBeNull();
    expect(loadDecor()).toEqual(parseState(JSON.stringify(row.state)));
    expect(syncDecor(row)).toBeNull();
  });

  it('sends changes made here, once', () => {
    saveDecor(decorated('genre:Horror'));
    const up = syncDecor(undefined)!;
    expect(up.state.layouts['My shelves']!.shelfThemes['genre:Horror']).toBe('forest');
    expect(syncDecor(up)).toBeNull();
  });

  it('decorations from before this existed are kept beside the ones online', () => {
    saveDecor(decorated('genre:Horror'));
    setDecorAt(1);
    const up = syncDecor({ at: 500, state: decorated('genre:Fantasy') })!;
    const themes = Object.values(up.state.layouts).flatMap((l) => Object.keys(l.shelfThemes));
    expect(themes.sort()).toEqual(['genre:Fantasy', 'genre:Horror']);
    expect(loadDecor()).toEqual(up.state);
  });
});
