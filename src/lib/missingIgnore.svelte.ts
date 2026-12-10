/** Which kinds of missing details you've said to ignore, shared by the shelf notice and Settings. */
import type { MissingKey } from './missing';

const KEY = 'consumed:missing-ignored';

function read(): MissingKey[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is MissingKey => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const missingIgnore = $state({ keys: read() });

export function setIgnored(key: MissingKey, on: boolean): void {
  missingIgnore.keys = on ? [...new Set([...missingIgnore.keys, key])] : missingIgnore.keys.filter((k) => k !== key);
  try {
    localStorage.setItem(KEY, JSON.stringify(missingIgnore.keys));
  } catch {
    /* not remembered */
  }
}
