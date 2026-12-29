/**
 * Dated copies of the whole library, kept online beside the live one. Sync
 * makes every device the same, mistakes included; these are what you go back
 * to when something was deleted or overwritten. One a day, made after a sync.
 * Covers aren't repeated in each copy: they stay in the covers storage.
 */
import { allGroups, applySync, listDeleted, listItems, putGroups } from '../db';
import { loadDecor, parseState, saveDecor, tellDecorChanged, type DecorState } from '../decor/store';
import type { Group } from '../groups';
import type { Item } from '../model';
import { takeShared, type Shared } from '../shared';
import { parseSyncFile, toSyncFile } from '../sync';
import { account, supabase } from './account.svelte';
import { coversWaiting } from './coversWaiting';

const BUCKET = 'backups';
const DAY_KEY = 'consumed:last-online-backup';
/** How many of the latest daily copies stay, besides the first of every month. */
export const KEEP_DAYS = 14;
export const KEEP_MONTHS = 24;
const NAME = /^\d{4}-\d{2}-\d{2}\.json$/;

export interface Snapshot {
  items: Item[];
  groups: Group[];
  shared?: Shared;
  decor?: DecorState;
  /** Items that had a cover, which can be fetched again. */
  covers: Set<string>;
}

const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);

/** Which copies to let go of: all but the newest days and the first of each month. */
export function toPrune(names: readonly string[]): string[] {
  const all = names.filter((n) => NAME.test(n)).sort();
  const keep = new Set(all.slice(-KEEP_DAYS));
  const firsts = new Map<string, string>();
  for (const n of all) if (!firsts.has(n.slice(0, 7))) firsts.set(n.slice(0, 7), n);
  for (const n of [...firsts.values()].slice(-KEEP_MONTHS)) keep.add(n);
  return all.filter((n) => !keep.has(n));
}

export async function packSnapshot(items: readonly Item[], groups: readonly Group[]): Promise<Blob> {
  const waiting = coversWaiting(); // online, just not on this device yet
  const covers = items.filter((i) => i.cover || waiting[i.id]).map((i) => i.id);
  const file = await toSyncFile(items.map((i) => { const { cover: _cover, ...rest } = i; return rest; }), new Date(), groups);
  return new Blob([JSON.stringify({ ...file, covers, decor: loadDecor() })], { type: 'application/json' });
}

export function readSnapshot(text: string): Snapshot | null {
  const parsed = parseSyncFile(text);
  if (!parsed.ok) return null;
  const raw = JSON.parse(text) as { covers?: unknown; decor?: unknown };
  return {
    items: parsed.items,
    groups: parsed.groups,
    ...(parsed.shared ? { shared: parsed.shared } : {}),
    ...(raw.decor ? { decor: parseState(JSON.stringify(raw.decor)) } : {}),
    covers: new Set(Array.isArray(raw.covers) ? raw.covers.filter((c): c is string => typeof c === 'string') : []),
  };
}

const sameThing = (i: Item) => `${i.type}|${i.title.trim().toLowerCase()}|${i.dateFinished}`;

export interface RestorePlan {
  /** In the copy, but gone (or in Recently deleted) here. */
  missing: Item[];
  /** Here too, but changed since. */
  changed: Item[];
}

export function planRestore(snap: Snapshot, local: readonly Item[]): RestorePlan {
  const live = new Map(local.filter((i) => i.deletedAt === undefined).map((i) => [i.id, i]));
  const things = new Set([...live.values()].map(sameThing));
  const wanted = snap.items.filter((i) => i.deletedAt === undefined);
  return {
    missing: wanted.filter((i) => !live.has(i.id) && !things.has(sameThing(i))),
    changed: wanted.filter((i) => live.has(i.id) && live.get(i.id)!.updatedAt !== i.updatedAt),
  };
}

/** Collections to save so what comes back stands where it stood. Nothing is taken out of a collection you have now, unless `all`. */
export function groupsToRestore(snap: Snapshot, here: readonly Group[], back: ReadonlySet<string>, all: boolean, now: number): Group[] {
  const mine = new Map(here.map((g) => [g.id, g]));
  const taken = new Set(here.filter((g) => !g.deletedAt).flatMap((g) => g.itemIds));
  const out: Group[] = [];
  for (const g of snap.groups) {
    if (g.deletedAt) continue;
    const m = mine.get(g.id);
    const lives = m && !m.deletedAt;
    if (all) {
      if (lives && m.updatedAt === g.updatedAt) continue;
      out.push({ ...g, itemIds: [...new Set([...g.itemIds, ...(lives ? m.itemIds : [])])], updatedAt: now });
    } else if (lives) {
      const add = g.itemIds.filter((id) => back.has(id) && !taken.has(id));
      if (add.length) out.push({ ...m, itemIds: [...m.itemIds, ...add], updatedAt: now });
    } else {
      const free = g.itemIds.filter((id) => !taken.has(id));
      if (free.length) out.push({ ...g, itemIds: free, updatedAt: now });
    }
  }
  return out;
}

async function bucket() {
  const c = await supabase();
  const uid = account.userId;
  if (!uid) throw new Error('signed out');
  return { c, uid, files: c.storage.from(BUCKET) };
}

/** The dates there are copies for, newest first. Null when they can't be read (never set up, or offline). */
export async function listBackups(): Promise<string[] | null> {
  try {
    const { uid, files } = await bucket();
    const { data, error } = await files.list(uid, { limit: 1000 });
    if (error) return null;
    return (data ?? []).map((f) => f.name).filter((n) => NAME.test(n)).sort().reverse().map((n) => n.slice(0, 10));
  } catch {
    return null;
  }
}

/** Is the place for the copies there? A missing one lists as empty, so it's asked for by name. */
const missingBucket = (e: { message?: string } | null) => /bucket not found/i.test(e?.message ?? '');

export type BackupOutcome = { ok: true; made: boolean } | { ok: false; message: string };

/** Makes today's copy, once a day. `again` replaces today's. */
export async function dailyBackup(again = false, now = Date.now()): Promise<BackupOutcome> {
  try {
    const { uid, files } = await bucket();
    const day = dayOf(now);
    const mark = `${uid} ${day}`;
    if (!again && remembered() === mark) return { ok: true, made: false };
    const items = await listItems();
    // An empty library is never worth keeping, and must not push a real copy out.
    if (!items.length) return { ok: true, made: false };
    const { data: have, error: listError } = await files.list(uid, { limit: 1000 });
    if (listError) throw listError;
    const name = `${day}.json`;
    const there = have?.some((f) => f.name === name) ?? false;
    if (!there || again) {
      const { error } = await files.upload(`${uid}/${name}`, await packSnapshot([...items, ...(await listDeleted())], await allGroups()), { upsert: again, contentType: 'application/json' });
      if (error) throw error;
      const old = toPrune([...(have ?? []).map((f) => f.name), name]);
      if (old.length) await files.remove(old.map((n) => `${uid}/${n}`));
    }
    remember(mark);
    return { ok: true, made: true };
  } catch (e) {
    return { ok: false, message: missingBucket(e as { message?: string }) ? 'Daily backups aren’t switched on yet: run supabase/schema.sql in Supabase again.' : 'Today’s backup couldn’t be saved. It’ll be tried again at the next sync.' };
  }
}

const remembered = () => {
  try { return localStorage.getItem(DAY_KEY); } catch { return null; }
};
const remember = (v: string) => {
  try { localStorage.setItem(DAY_KEY, v); } catch { /* checked online next time */ }
};

export async function openBackup(day: string): Promise<Snapshot | null> {
  try {
    const { uid, files } = await bucket();
    const { data, error } = await files.download(`${uid}/${day}.json`);
    return error || !data ? null : readSnapshot(await data.text());
  } catch {
    return null;
  }
}

/**
 * Brings back what's missing, and with `all` also puts everything else in the
 * copy back as it was. Things added since always stay.
 */
export async function restoreBackup(snap: Snapshot, all: boolean, now = Date.now()): Promise<number> {
  const local = [...(await listItems()), ...(await listDeleted())];
  const here = new Map(local.map((i) => [i.id, i]));
  const plan = planRestore(snap, local);
  const chosen = all ? [...plan.missing, ...plan.changed] : plan.missing;
  const { c, uid } = await bucket();
  const save: Item[] = [];
  const queue = [...chosen];
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      let cover = here.get(item.id)?.cover;
      if (!cover && snap.covers.has(item.id)) {
        const { data } = await c.storage.from('covers').download(`${uid}/${item.id}`).catch(() => ({ data: null }));
        if (data && /^image\/(jpeg|png|webp)$/.test(data.type)) cover = data;
      }
      // Newer than anything anywhere, so sync carries it to every device.
      save.push({ ...item, updatedAt: Math.max(now, (here.get(item.id)?.updatedAt ?? 0) + 1), ...(cover ? { cover } : {}) });
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  await applySync(save);
  await putGroups(groupsToRestore(snap, await allGroups(), new Set(save.map((i) => i.id)), all, now));
  // Your own genres and names: what's missing is added, what's set here stays.
  takeShared(snap.shared && { ...snap.shared, at: 0 });
  if (all && snap.decor && saveDecor(snap.decor)) tellDecorChanged();
  return save.length;
}

/** Part of deleting the online copy. */
export async function deleteBackups(): Promise<void> {
  const { uid, files } = await bucket();
  for (;;) {
    const { data, error } = await files.list(uid, { limit: 1000 });
    if (error) throw error;
    if (!data?.length) break;
    const gone = await files.remove(data.map((f) => `${uid}/${f.name}`));
    if (gone.error) throw gone.error;
  }
  try { localStorage.removeItem(DAY_KEY); } catch { /* fine */ }
}
