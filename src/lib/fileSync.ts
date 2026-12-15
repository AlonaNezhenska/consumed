/**
 * Browser File System Access API integration for M10 file sync.
 *
 * Stores the chosen FileSystemFileHandle in a small local IndexedDB store
 * so the user doesn't have to pick their OneDrive / iCloud file every time.
 * Falls back gracefully on browsers without File System Access (Safari,
 * Firefox) via manual merge + download in SyncSettings.svelte.
 */
import { allGroups, applySync, putGroups } from './db';
import { mergeGroups } from './groups';
import type { Item } from './model';
import { isEmptyShared, sameShared, takeShared } from './shared';
import { mergeLibraries, parseSyncFile, realias, toSyncFile, type SyncMergeResult } from './sync';

const PREFS_KEY = 'consumed.sync.v1';
const HANDLE_DB = 'consumed-sync-handles';
const HANDLE_STORE = 'handles';
const HANDLE_KEY = 'primary';

export interface SyncPrefs {
  autoSync: boolean;
  lastSyncedAt?: number;
  fileName?: string;
}

export interface SyncFileHandleLike {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
  queryPermission?(opts?: { mode?: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?(opts?: { mode?: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
}

interface PickerWindow extends Window {
  showSaveFilePicker?: (opts?: unknown) => Promise<SyncFileHandleLike>;
  showOpenFilePicker?: (opts?: unknown) => Promise<SyncFileHandleLike[]>;
}

export function isFileSystemSyncSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as PickerWindow;
  return typeof w.showSaveFilePicker === 'function' && typeof w.showOpenFilePicker === 'function';
}

export function loadSyncPrefs(): SyncPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Record<string, unknown>;
    return {
      autoSync: raw.autoSync === true,
      ...(typeof raw.lastSyncedAt === 'number' ? { lastSyncedAt: raw.lastSyncedAt } : {}),
      ...(typeof raw.fileName === 'string' ? { fileName: raw.fileName } : {}),
    };
  } catch {
    return { autoSync: false };
  }
}

export function saveSyncPrefs(prefs: SyncPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Private browsing or quota full.
  }
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(HANDLE_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(HANDLE_STORE)) {
        req.result.createObjectStore(HANDLE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getSavedSyncHandle(): Promise<SyncFileHandleLike | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openHandleDb();
    return await new Promise<SyncFileHandleLike | null>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, 'readonly');
      const req = tx.objectStore(HANDLE_STORE).get(HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as SyncFileHandleLike | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveSyncHandle(handle: SyncFileHandleLike): Promise<void> {
  const db = await openHandleDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(HANDLE_STORE, 'readwrite');
    tx.objectStore(HANDLE_STORE).put(handle, HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  const prefs = loadSyncPrefs();
  saveSyncPrefs({ ...prefs, fileName: handle.name });
}

export async function clearSavedSyncHandle(): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, 'readwrite');
      tx.objectStore(HANDLE_STORE).delete(HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore if unavailable.
  }
  saveSyncPrefs({ autoSync: false });
}

const JSON_TYPES = [{ description: 'consumed sync file', accept: { 'application/json': ['.json'] } }];

export async function pickNewSyncFile(): Promise<SyncFileHandleLike> {
  const w = window as PickerWindow;
  if (!w.showSaveFilePicker) throw new Error('File sync is not supported in this browser.');
  const handle = await w.showSaveFilePicker({
    suggestedName: 'consumed-sync.json',
    types: JSON_TYPES,
  });
  await saveSyncHandle(handle);
  return handle;
}

export async function pickExistingSyncFile(): Promise<SyncFileHandleLike> {
  const w = window as PickerWindow;
  if (!w.showOpenFilePicker) throw new Error('File sync is not supported in this browser.');
  const [handle] = await w.showOpenFilePicker({
    multiple: false,
    types: JSON_TYPES,
  });
  if (!handle) throw new Error('No file chosen.');
  await saveSyncHandle(handle);
  return handle;
}

export async function ensureHandlePermission(handle: SyncFileHandleLike, prompt: boolean): Promise<boolean> {
  const opts = { mode: 'readwrite' as const };
  if (typeof handle.queryPermission === 'function') {
    const current = await handle.queryPermission(opts);
    if (current === 'granted') return true;
    if (!prompt) return false;
  }
  if (typeof handle.requestPermission === 'function') {
    return (await handle.requestPermission(opts)) === 'granted';
  }
  return true;
}

export type HandleSyncOutcome =
  | { ok: false; message: string }
  | { ok: true; result: SyncMergeResult; syncedAt: number };

/**
 * Performs a full two-way sync with a connected FileSystemFileHandle:
 * reads the file, merges with local items, saves incoming changes to
 * IndexedDB, and writes the merged library back to the sync file.
 */
export async function syncWithHandle(
  handle: SyncFileHandleLike,
  localItems: Item[],
  opts: { promptPermission?: boolean } = {},
): Promise<HandleSyncOutcome> {
  const allowed = await ensureHandlePermission(handle, opts.promptPermission ?? true);
  if (!allowed) {
    return { ok: false, message: 'Permission to access the sync file was not granted.' };
  }

  let text = '';
  try {
    const file = await handle.getFile();
    text = await file.text();
  } catch {
    return { ok: false, message: "Couldn't read the sync file. Check that it still exists." };
  }

  const parsed = parseSyncFile(text);
  if (!parsed.ok) return parsed;

  const result = mergeLibraries(localItems, parsed.items, parsed.invalid);

  if (result.toSave.length > 0) {
    await applySync(result.toSave);
  }
  const groups = mergeGroups(await allGroups(), realias(parsed.groups, result.aliases));
  await putGroups(groups.toSave);

  const shared = takeShared(parsed.shared);
  const sharedChanged = parsed.shared ? !sameShared(shared, parsed.shared) : !isEmptyShared(shared);

  const shouldWrite = sharedChanged || result.remoteChanged || groups.remoteChanged || text.trim() === '' || result.toSave.length > 0 || groups.toSave.length > 0;
  if (shouldWrite) {
    try {
      const payload = JSON.stringify(await toSyncFile(result.merged, new Date(), await allGroups()));
      const writable = await handle.createWritable();
      await writable.write(payload);
      await writable.close();
    } catch {
      return { ok: false, message: "Merged locally, but couldn't write back to the sync file." };
    }
  }

  const syncedAt = Date.now();
  const prefs = loadSyncPrefs();
  saveSyncPrefs({ ...prefs, fileName: handle.name, lastSyncedAt: syncedAt });
  return { ok: true, result, syncedAt };
}
