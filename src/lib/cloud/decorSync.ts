/** Shelf decorations and your own shelves, in one row beside the collections. */
import { decorAt, defaultState, loadDecor, parseState, saveDecor, setDecorAt, tellDecorChanged, type DecorState } from '../decor/store';

export const DECOR_ID = 'consumed-decor';
/** The row's limit online is 3 MB. */
const MAX = 2_900_000;

/** Decorations made before they synced: kept beside the ones that arrive, never replaced by them. */
export function joinDecor(theirs: DecorState, mine: DecorState): DecorState {
  const out: DecorState = JSON.parse(JSON.stringify(theirs));
  const known = new Set(Object.values(out.layouts).map((l) => JSON.stringify(l)));
  const plain = JSON.stringify(Object.values(defaultState().layouts)[0]);
  for (const [name, l] of Object.entries(mine.layouts)) {
    const text = JSON.stringify(l);
    if (known.has(text) || text === plain || Object.keys(out.layouts).length >= 12) continue;
    let as = name;
    for (let n = 2; out.layouts[as]; n++) as = `${name.slice(0, 34)} (${n})`;
    out.layouts[as] = l;
  }
  return out;
}

/** Takes the newer one. Returns the row to send up, or null when online is up to date. */
export function syncDecor(row: unknown, now = Date.now()): { at: number; state: DecorState } | null {
  const o = (row && typeof row === 'object' ? row : {}) as { at?: unknown; state?: unknown };
  const theirsAt = typeof o.at === 'number' && Number.isFinite(o.at) && o.state ? Math.min(o.at, now) : 0;
  const mineAt = decorAt();
  if (theirsAt > mineAt) {
    const theirs = parseState(JSON.stringify(o.state));
    const joined = mineAt === 1 ? joinDecor(theirs, loadDecor()) : theirs;
    const added = Object.keys(joined.layouts).length > Object.keys(theirs.layouts).length;
    if (!saveDecor(joined)) return null; // no room on this device; online stays as it is
    setDecorAt(added ? now : theirsAt);
    tellDecorChanged();
    return added ? { at: now, state: joined } : null;
  }
  if (mineAt <= theirsAt) return null;
  const at = mineAt === 1 ? now : mineAt;
  setDecorAt(at);
  return { at, state: loadDecor() };
}

export const decorTooBig = (state: DecorState) => JSON.stringify(state).length > MAX;
