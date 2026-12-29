// --- Covers still to fetch -------------------------------------------------
// A cover that couldn't be downloaded is tried again next time. Until then this
// device neither replaces nor removes the one online.
const WAIT_KEY = 'consumed:covers-waiting';
/** item id → the online cover's fingerprint, and what we had here at the time. */
export type Waiting = Record<string, { rev: string; had: string | null }>;

export function coversWaiting(): Waiting {
  try {
    const raw = JSON.parse(localStorage.getItem(WAIT_KEY) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, w]) => w && typeof w.rev === 'string')) as Waiting;
  } catch {
    return {};
  }
}

export function saveWaiting(w: Waiting): void {
  try {
    localStorage.setItem(WAIT_KEY, JSON.stringify(w));
  } catch {
    /* not remembered */
  }
}
