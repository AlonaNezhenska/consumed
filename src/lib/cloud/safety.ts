/**
 * Is the library saved anywhere but in this browser? Each address keeps its own
 * library, so without the online copy a new address (or cleared data) looks
 * like everything is gone. This decides when to say so.
 */
export interface SafetyInput {
  /** Accounts are set up on this copy of the app. */
  available: boolean;
  /** It's known whether someone is signed in. */
  ready: boolean;
  signedIn: boolean;
  /** How many things are here; null while the library is opening. */
  count: number | null;
  /** The last sync failed, and the device is online. */
  failing: boolean;
  /** "Not now" until then. Never hides a failing sync. */
  snoozedUntil: number;
}
export type Safety = 'empty' | 'only-here' | 'failing' | null;

export function safetyOf(i: SafetyInput, now = Date.now()): Safety {
  if (!i.available || !i.ready || i.count === null) return null;
  if (i.signedIn) return i.failing ? 'failing' : null;
  if (i.count === 0) return 'empty';
  return i.snoozedUntil > now ? null : 'only-here';
}

/** An address that belongs to a Wi-Fi network, and so may stop working on another one. */
export const addressCanChange = (host: string): boolean => /^\d{1,3}(\.\d{1,3}){3}$/.test(host) && !host.startsWith('127.') || host.startsWith('[') && host !== '[::1]' || host.endsWith('.local');

const KEY = 'consumed:only-here-snooze';
const WEEK = 7 * 24 * 60 * 60 * 1000;

export function snoozedUntil(): number {
  try {
    const v = Number(localStorage.getItem(KEY));
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}
/** Hides "only in this browser" for a week. */
export function snooze(now = Date.now()): number {
  try {
    localStorage.setItem(KEY, String(now + WEEK));
  } catch {
    /* it may show again sooner */
  }
  return now + WEEK;
}
