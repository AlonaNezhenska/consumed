/** When your own genres or universe names last changed here, so the newest wins between devices. */
const KEY = 'consumed:shared-at';

export function sharedAt(): number {
  try {
    const v = Number(localStorage.getItem(KEY));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

export function touchShared(at = Date.now()): void {
  try {
    localStorage.setItem(KEY, String(at));
  } catch {
    /* not remembered */
  }
}
