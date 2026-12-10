/**
 * Two-way sync with the online copy (Supabase). Works like the sync file:
 * the cloud is read as if it were one, checked with the same allowlists
 * (parseSyncFile), merged with the same rules (newest change wins), and
 * only what changed is written back. Covers live in private storage.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { allGroups, applySync, listDeleted, listItems, putGroups } from '../db';
import { mergeGroups } from '../groups';
import { groupsToFile } from '../portability';
import { SCHEMA_VERSION, type Item } from '../model';
import { mergeLibraries, parseSyncFile, toSyncFile, type SyncMergeResult } from '../sync';
import { account, cloudStatus, supabase } from './account.svelte';

const PREFS_KEY = 'consumed.cloud.v1';
const PAGE = 500;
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
    .then((r) => {
      cloudStatus.state = r.ok ? 'ok' : 'error';
      if (r.ok) cloudStatus.at = r.syncedAt;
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
    const [rows, groupRows] = await Promise.all([
      readAll<RemoteItem>(c, 'items', 'id, updated_at, cover_rev, data'),
      readAll<RemoteGroup>(c, 'groups', 'id, updated_at, data'),
    ]);
    const asFile = { app: 'consumed', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), syncedAt: new Date().toISOString(), items: rows.map((r) => r.data), groups: groupRows.map((g) => g.data) };
    const parsed = parseSyncFile(JSON.stringify(asFile));
    if (!parsed.ok) return { ok: false, message: 'The online copy couldn’t be read.' };
    const remote = new Map(rows.map((r) => [r.id, r]));

    // 2. Merge with this device.
    const local = [...(await listItems()), ...(await listDeleted())];
    const localById = new Map(local.map((i) => [i.id, i]));
    const result = mergeLibraries(local, parsed.items, parsed.invalid);

    // Incoming items arrive without covers: keep ours if it's the same one, else fetch theirs.
    for (const item of result.toSave) {
      const rev = remote.get(item.id)?.cover_rev;
      const mine = localById.get(item.id)?.cover;
      if (!rev) continue;
      if (mine && (await coverRev(mine)) === rev) {
        item.cover = mine;
        continue;
      }
      const { data } = await c.storage.from('covers').download(`${uid}/${item.id}`);
      if (data && IMAGE_TYPES.includes(data.type) && data.size <= 2 * 1024 * 1024) item.cover = data;
    }
    if (result.toSave.length) await applySync(result.toSave);

    const groups = mergeGroups(await allGroups(), parsed.groups);
    if (groups.toSave.length) await putGroups(groups.toSave);

    // 3. Send up whatever is newer here.
    const now = [...(await listItems()), ...(await listDeleted())];
    const up: { id: string; updated_at: number; deleted_at: number | null; cover_rev: string | null; data: unknown }[] = [];
    for (const item of now) {
      const there = remote.get(item.id);
      if (there && there.updated_at >= item.updatedAt) continue;
      const [entry] = (await toSyncFile([item as Item])).items;
      if (!entry) continue;
      delete entry.cover;
      const rev = item.cover ? await coverRev(item.cover) : null;
      if (item.cover && rev !== there?.cover_rev) {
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

    const syncedAt = Date.now();
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ lastSyncedAt: syncedAt }));
    } catch {
      /* not remembered */
    }
    return { ok: true, result: { ...result, pushed: up.length }, syncedAt };
  } catch {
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

/** Removes the online copy (rows and covers). This device keeps everything. */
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
    localStorage.removeItem(PREFS_KEY);
    return { ok: true, message: 'The online copy is deleted. Everything on this device is still here.' };
  } catch {
    return { ok: false, message: 'Couldn’t delete the online copy. Try again.' };
  }
}
