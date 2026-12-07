/**
 * Monthly backup reminder. A gentle nudge, never a nag: it appears once a
 * month at most, "Not now" snoozes it for a month, and it can be turned off.
 * Stored on this device only.
 */

const KEY = 'consumed:backup';
const MONTH = 30 * 24 * 60 * 60 * 1000;

export interface BackupPrefs {
  lastBackup?: number;
  snoozedUntil?: number;
  off?: boolean;
}

export function loadBackupPrefs(): BackupPrefs {
  try {
    const d: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof d !== 'object' || d === null) return {};
    const r = d as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    const prefs: BackupPrefs = {};
    const last = num(r.lastBackup);
    const snooze = num(r.snoozedUntil);
    if (last !== undefined) prefs.lastBackup = last;
    if (snooze !== undefined) prefs.snoozedUntil = snooze;
    if (r.off === true) prefs.off = true;
    return prefs;
  } catch {
    return {};
  }
}

export function saveBackupPrefs(p: BackupPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable: the reminder may show again */
  }
}

/** True when a reminder is due: a month since the last backup (or since the first item, if never). */
export function shouldRemind(p: BackupPrefs, itemCount: number, oldestCreatedAt: number | undefined, now = Date.now()): boolean {
  if (p.off || itemCount === 0) return false;
  if (p.snoozedUntil !== undefined && p.snoozedUntil > now) return false;
  const since = p.lastBackup ?? oldestCreatedAt;
  return since !== undefined && now - since >= MONTH;
}

export const snoozeMonth = (now = Date.now()) => now + MONTH;
