/** Which kinds of missing details you've said to ignore, shared by the shelf notice and Settings. */
import type { MissingKey } from './missing';

const KEY = 'consumed:missing-ignored';
const ITEMS_KEY = 'consumed:missing-ignored-items';

function read<T extends string>(key: string): T[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is T => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Kinds of problem you've said don't matter, and single things you've set aside. */
export const missingIgnore = $state({ keys: read<MissingKey>(KEY), items: read<string>(ITEMS_KEY) });

export function setItemIgnored(id: string, on: boolean): void {
  missingIgnore.items = on ? [...new Set([...missingIgnore.items, id])] : missingIgnore.items.filter((x) => x !== id);
  try {
    localStorage.setItem(ITEMS_KEY, JSON.stringify(missingIgnore.items));
  } catch {
    /* not remembered */
  }
}

export function setIgnored(key: MissingKey, on: boolean): void {
  missingIgnore.keys = on ? [...new Set([...missingIgnore.keys, key])] : missingIgnore.keys.filter((k) => k !== key);
  try {
    localStorage.setItem(KEY, JSON.stringify(missingIgnore.keys));
  } catch {
    /* not remembered */
  }
}
