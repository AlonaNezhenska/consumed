/**
 * Two-way sync with the online copy (Supabase). Works like the sync file:
 * the cloud is read as if it were one, checked with the same allowlists
 * (parseSyncFile), merged with the same rules (newest change wins), and
 * only what changed is written back. Covers live in private storage.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { allGroups, applySync, getItem, listDeleted, listItems, putGroups } from '../db';
import { mergeGroups } from '../groups';
import { groupsToFile } from '../portability';
import { SCHEMA_VERSION, type Item } from '../model';
import { cleanShared, isEmptyShared, sameShared, takeShared } from '../shared';
import { mergeLibraries, parseSyncFile, realias, toSyncFile, type SyncMergeResult } from '../sync';
import { account, cloudStatus, supabase } from './account.svelte';
import { dailyBackup, deleteBackups } from './backups';
import { coversWaiting, saveWaiting } from './coversWaiting';
import { DECOR_ID, decorTooBig, syncDecor } from './decorSync';

const PREFS_KEY = 'consumed.cloud.v1';
const PAGE = 500;
/**
 * One extra row in `groups`: your own genres and universe names, and the newest
 * data version that has synced. Older copies of the app skip rows like it.
 */
const SHARED_ID = 'consumed-shared';
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface RemoteItem { id: string; updated_at: number; cover_rev: string | null; data: unknown }
interface RemoteGroup { id: string; updated_at: number; data: unknown }

export type CloudOutcome = { ok: true; result: SyncMergeResult; syncedAt: number } | { ok: false; message: string };

export function lastCloudSync(): number | null {
  try {
    const v = Number(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}').lastSyncedAt);
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

/** A short fingerprint of a cover, so unchanged covers aren't sent again. */
export async function coverRev(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  // crypto.subtle only exists on https and localhost; over plain Wi-Fi http, a simple
  // fingerprint does the same job here (it only spots changes, it guards nothing).
  if (globalThis.crypto?.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(hash).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    a = Math.imul(a ^ bytes[i]!, 0x01000193) >>> 0;
    b = Math.imul(b ^ bytes[bytes.length - 1 - i]!, 0x811c9dc5) >>> 0;
  }
  return `f${bytes.length.toString(16)}-${a.toString(16)}-${b.toString(16)}`;
}

async function readAll<T>(c: SupabaseClient, table: string, columns: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await c.from(table).select(columns).order('id').range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return out;
  }
}

let running: Promise<CloudOutcome> | null = null;

/** One sync at a time; a second call while one runs gets the same result. */
export function cloudSync(): Promise<CloudOutcome> {
  if (!running) cloudStatus.state = 'syncing';
  running ??= run()
    .then(async (r) => {
      if (r.ok) {
        const b = await dailyBackup();
        cloudStatus.backupProblem = b.ok ? '' : b.message;
      }
      cloudStatus.state = r.ok ? 'ok' : 'error';
      if (r.ok) cloudStatus.at = r.syncedAt;
      cloudStatus.problem = r.ok ? '' : r.message;
      return r;
    })
    .finally(() => (running = null));
  return running;
}

async function run(): Promise<CloudOutcome> {
  let c: SupabaseClient;
  try {
    c = await supabase();
  } catch {
    return { ok: false, message: 'Accounts aren’t set up here.' };
  }
  const uid = account.userId;
  if (!uid) return { ok: false, message: 'Sign in to sync.' };

  try {
    // 1. Read the online copy and check it like any file from outside.
    const [rows, allRows] = await Promise.all([
      readAll<RemoteItem>(c, 'items', 'id, updated_at, cover_rev, data'),
      readAll<RemoteGroup>(c, 'groups', 'id, updated_at, data'),
    ]);
    const sharedRow = allRows.find((g) => g.id === SHARED_ID);
    const groupRows = allRows.filter((g) => g.id !== SHARED_ID && g.id !== DECOR_ID);
    const sharedData = (sharedRow?.data ?? {}) as Record<string, unknown>;
    // Another device already saves a newer kind of data: reading or writing here could lose some of it.
    if (typeof sharedData.schemaVersion === 'number' && sharedData.schemaVersion > SCHEMA_VERSION) {
      return { ok: false, message: 'Another device uses a newer version of consumed. Update the app here first; nothing was changed.' };
    }
    const asFile = { app: 'consumed', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), syncedAt: new Date().toISOString(), items: rows.map((r) => r.data), groups: groupRows.map((g) => g.data) };
    const parsed = parseSyncFile(JSON.stringify(asFile));
    if (!parsed.ok) return { ok: false, message: 'The online copy couldn’t be read.' };
    const remote = new Map(rows.map((r) => [r.id, r]));

    // 2. Merge with this device.
    const local = [...(await listItems()), ...(await listDeleted())];
    const localById = new Map(local.map((i) => [i.id, i]));
    const result = mergeLibraries(local, parsed.items, parsed.invalid);

    const wait = coversWaiting();
    const fetchCover = async (id: string): Promise<Blob | null> => {
      try {
        const { data } = await c.storage.from('covers').download(`${uid}/${id}`);
        return data && IMAGE_TYPES.includes(data.type) && data.size <= 2 * 1024 * 1024 ? data : null;
      } catch {
        return null;
      }
    };
    // Incoming items arrive without covers: keep ours if it's the same one, else fetch theirs.
    const remoteIdOf = new Map([...result.aliases].map(([theirs, ours]) => [ours, theirs]));
    for (const item of result.toSave) {
      const from = remote.has(item.id) ? item.id : (remoteIdOf.get(item.id) ?? item.id);
      const rev = remote.get(from)?.cover_rev;
      const mine = localById.get(item.id)?.cover;
      if (!rev) {
        delete wait[item.id];
        // Joined with a copy that has no cover: ours stays.
        if (mine && from !== item.id) item.cover = mine;
        continue;
      }
      const had = mine ? await coverRev(mine) : null;
      if (mine && had === rev) {
        item.cover = mine;
        delete wait[item.id];
        continue;
      }
      if (mine) item.cover = mine;
      // Fetched last, once the library itself is here to use.
      if (from === item.id) wait[item.id] = { rev, had };
      else {
        const got = await fetchCover(from);
        if (got) item.cover = got;
      }
    }
    saveWaiting(wait); // before saving the items, so a missing cover is never taken for a removed one
    if (result.toSave.length) await applySync(result.toSave);

    const groups = mergeGroups(await allGroups(), realias(parsed.groups, result.aliases));
    if (groups.toSave.length) await putGroups(groups.toSave);

    if (result.toSave.length || groups.toSave.length) cloudStatus.arrived += 1;

    // 3. Send up whatever is newer here.
    const now = [...(await listItems()), ...(await listDeleted())];
    const up: { id: string; updated_at: number; deleted_at: number | null; cover_rev: string | null; data: unknown }[] = [];
    for (const item of now) {
      const there = remote.get(item.id);
      if (there && there.updated_at >= item.updatedAt) continue;
      const [entry] = (await toSyncFile([item as Item])).items;
      if (!entry) continue;
      delete entry.cover;
      let rev = item.cover ? await coverRev(item.cover) : null;
      const w = wait[item.id];
      if (w && w.had === rev && there?.cover_rev === w.rev) rev = w.rev; // not fetched yet: leave the online one alone
      else if (item.cover && rev !== there?.cover_rev) {
        const { error } = await c.storage.from('covers').upload(`${uid}/${item.id}`, item.cover, { upsert: true, contentType: item.cover.type });
        if (error) throw error;
      } else if (!item.cover && there?.cover_rev) {
        await c.storage.from('covers').remove([`${uid}/${item.id}`]);
      }
      up.push({ id: item.id, updated_at: item.updatedAt, deleted_at: item.deletedAt ?? null, cover_rev: rev, data: entry });
    }
    for (let i = 0; i < up.length; i += 100) {
      const { error } = await c.from('items').upsert(up.slice(i, i + 100), { onConflict: 'user_id,id' });
      if (error) throw error;
    }

    const remoteGroups = new Map(groupRows.map((g) => [g.id, g.updated_at]));
    const groupsUp = (await allGroups()).filter((g) => (remoteGroups.get(g.id) ?? -1) < g.updatedAt);
    if (groupsUp.length) {
      const files = await groupsToFile(groupsUp, true);
      const { error } = await c.from('groups').upsert(groupsUp.map((g, k) => ({ id: g.id, updated_at: g.updatedAt, data: files[k] })), { onConflict: 'user_id,id' });
      if (error) throw error;
    }

    // 4. Your own genres and universe names, and which version of the data this is.
    const theirs = cleanShared(sharedData);
    const shared = takeShared(theirs);
    if ((theirs ? !sameShared(shared, theirs) : !isEmptyShared(shared)) || sharedData.schemaVersion !== SCHEMA_VERSION) {
      const { error } = await c.from('groups').upsert([{ id: SHARED_ID, updated_at: shared.at, data: { schemaVersion: SCHEMA_VERSION, ...shared } }], { onConflict: 'user_id,id' });
      if (error) throw error;
    }

    // 5. Shelf decorations and your own shelves.
    const decor = syncDecor(allRows.find((g) => g.id === DECOR_ID)?.data);
    if (decor) {
      if (decorTooBig(decor.state)) return { ok: false, message: 'Your books are saved online, but your shelf decorations are too big to save. Take away a photo or two from the shelves.' };
      const { error } = await c.from('groups').upsert([{ id: DECOR_ID, updated_at: decor.at, data: decor }], { onConflict: 'user_id,id' });
      if (error) throw error;
    }

    const syncedAt = Date.now();
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ lastSyncedAt: syncedAt }));
    } catch {
      /* not remembered */
    }

    // 6. Covers still to fetch, now or left from last time: a few at once, saved as they
    // come, so closing the app loses nothing. Anything you've changed since wins.
    const covers: Item[] = [];
    const queue = Object.entries(wait);
    let shownAt = Date.now();
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [id, w] = next;
        const before = await getItem(id);
        const rev = before?.cover ? await coverRev(before.cover) : null;
        if (!before || rev !== w.had || remote.get(id)?.cover_rev !== w.rev) {
          delete wait[id];
          continue;
        }
        const got = await fetchCover(id);
        const item = await getItem(id);
        if (!got || !item || item.updatedAt !== before.updatedAt) continue;
        const withCover = { ...item, cover: got };
        await applySync([withCover]);
        covers.push(withCover);
        delete wait[id];
        if (Date.now() - shownAt > 6000) {
          shownAt = Date.now();
          saveWaiting(wait);
          cloudStatus.arrived += 1;
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    saveWaiting(wait);
    return { ok: true, result: { ...result, pushed: up.length, toSave: [...result.toSave, ...covers] }, syncedAt };
  } catch (e) {
    // The tables are there but this account may not use them: the setup file was never run, or an old one was.
    if (['42501', '42P01', 'PGRST205'].includes((e as { code?: string } | null)?.code ?? '')) {
      return { ok: false, message: 'Nothing is being saved online: the database isn’t set up to let the app in. Run supabase/schema.sql in Supabase again, then press Sync now.' };
    }
    return { ok: false, message: navigator.onLine ? 'Sync had a problem. Your library here is safe; try again.' : 'You’re offline. It’ll sync when you’re back.' };
  }
}

/** How many items (not in Recently deleted) are stored online for this account. */
export async function onlineCount(): Promise<number | null> {
  try {
    const c = await supabase();
    const { count, error } = await c.from('items').select('id', { count: 'exact', head: true }).is('deleted_at', null);
    return error ? null : (count ?? 0);
  } catch {
    return null;
  }
}

/** Removes the online copy (rows, covers and daily backups). This device keeps everything. */
export async function deleteOnlineCopy(): Promise<{ ok: boolean; message: string }> {
  try {
    const c = await supabase();
    const uid = account.userId;
    if (!uid) return { ok: false, message: 'Sign in first.' };
    for (;;) {
      const { data } = await c.storage.from('covers').list(uid, { limit: 1000 });
      if (!data?.length) break;
      await c.storage.from('covers').remove(data.map((f) => `${uid}/${f.name}`));
    }
    const a = await c.from('items').delete().eq('user_id', uid);
    const b = await c.from('groups').delete().eq('user_id', uid);
    if (a.error || b.error) throw a.error ?? b.error;
    await deleteBackups();
    localStorage.removeItem(PREFS_KEY);
    return { ok: true, message: 'The online copy is deleted. Everything on this device is still here.' };
  } catch {
    return { ok: false, message: 'Couldn’t delete the online copy. Try again.' };
  }
}
