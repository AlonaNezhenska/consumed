/**
 * Things that belong to the whole library rather than to one item: genres you
 * made yourself (with their colours and which genre they stand under), the
 * names you gave universes and how each notebook looks. They travel in backups and sync. Checked field by
 * field like everything else from outside; two copies are joined, never replaced.
 */
import { ALL_GENRES, MAX_CUSTOM, cleanCustom, loadCustomGenreList, saveCustomGenreList, type CustomGenre } from './genres';
import { sharedAt, touchShared } from './sharedAt';
import { cleanSettings, mergeSettings, readSettings, writeSettings, type AllSettings } from './notebook/settings';
import { cleanNames, readNames, writeNames } from './universes';

export interface Shared {
  at: number;
  genres: CustomGenre[];
  universeNames: Record<string, string>;
  /** Each notebook's settings, by item. Each has its own time, so `at` doesn't decide here. */
  notebooks?: AllSettings;
}

/** Leaves the key out when there's nothing in it. */
const books = (notebooks: AllSettings) => (Object.keys(notebooks).length ? { notebooks } : {});

export const isEmptyShared = (s: Shared) => s.genres.length === 0 && Object.keys(s.universeNames).length === 0 && !Object.keys(s.notebooks ?? {}).length;

export const readShared = (): Shared => ({ at: sharedAt(), genres: loadCustomGenreList(), universeNames: readNames(), ...books(readSettings()) });

export function cleanShared(raw: unknown, now = Date.now()): Shared | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const out: Shared = {
    at: typeof o.at === 'number' && Number.isFinite(o.at) && o.at >= 0 ? Math.min(o.at, now) : 0,
    genres: (Array.isArray(o.genres) ? o.genres : [])
      .slice(0, MAX_CUSTOM)
      .map(cleanCustom)
      .filter((g): g is CustomGenre => !!g && !ALL_GENRES.some((x) => x.toLowerCase() === g.name.toLowerCase())),
    universeNames: cleanNames(o.universeNames),
    ...books(cleanSettings(o.notebooks, now)),
  };
  return isEmptyShared(out) ? undefined : out;
}

/** Everything from both; where they disagree, the one changed last wins. */
export function mergeShared(a: Shared, b: Shared): Shared {
  const [newer, older] = a.at >= b.at ? [a, b] : [b, a];
  const has = new Set(newer.genres.map((g) => g.name.toLowerCase()));
  return {
    at: newer.at,
    genres: [...newer.genres, ...older.genres.filter((g) => !has.has(g.name.toLowerCase()))].slice(0, MAX_CUSTOM),
    universeNames: { ...older.universeNames, ...newer.universeNames },
    ...books(mergeSettings(newer.notebooks ?? {}, older.notebooks ?? {})),
  };
}

const canon = (s: Shared) =>
  JSON.stringify([
    [...s.genres].sort((x, y) => x.name.localeCompare(y.name)).map((g) => [g.name, g.color, g.parent ?? '']),
    Object.entries(s.universeNames).sort(([x], [y]) => x.localeCompare(y)),
    Object.entries(s.notebooks ?? {}).sort(([x], [y]) => x.localeCompare(y)).map(([id, n]) => [id, n.at, n.cover ?? '', n.layout ?? '', n.paper ?? '', n.bg ?? '']),
  ]);
export const sameShared = (a: Shared, b: Shared) => canon(a) === canon(b);

/** Joins what came from outside into this device's. Returns the result. */
export function takeShared(from: Shared | undefined): Shared {
  const mine = readShared();
  if (!from) return mine;
  const next = mergeShared(mine, from);
  if (!sameShared(mine, next)) {
    saveCustomGenreList(next.genres);
    writeNames(next.universeNames);
    writeSettings(next.notebooks ?? {});
  }
  if (next.at !== mine.at) touchShared(next.at);
  return next;
}
