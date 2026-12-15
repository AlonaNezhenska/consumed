/**
 * Universes: everything joined up through links (sequels, spin-offs,
 * seasons, adaptations, same universe). Worked out from the links each
 * time, so they never go out of date; only a name you give one is stored.
 */
import { suggestName } from './groups';
import { minutesWatched, wordsOf, type Item, type ItemType } from './model';
import type { LinkKind } from './search/types';
import { touchShared } from './sharedAt';

export interface Universe {
  /** Stable while its members stay: the smallest member id. */
  id: string;
  name: string;
  /** In story order where known: by release date, then when you finished it. */
  items: Item[];
  types: ItemType[];
  /** Finished, out of all of it. */
  done: number;
  /** About how long it all took you, in minutes. */
  minutes: number;
}

/** "Related" is too loose to pull things into one universe. */
const JOINS: readonly LinkKind[] = ['part_of', 'has_part', 'sequel', 'prequel', 'adaptation_of', 'adapted_as', 'spinoff', 'same_universe'];

const NAMES_KEY = 'consumed:universe-names';

/** Names from storage, a backup or another device, checked. */
export function cleanNames(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).slice(0, 2000).filter(([k, v]) => /^[0-9a-z-]{1,64}$/i.test(k) && typeof v === 'string' && v.trim() && v.length <= 120));
}

export function readNames(): Record<string, string> {
  try {
    return cleanNames(JSON.parse(localStorage.getItem(NAMES_KEY) ?? '{}'));
  } catch {
    return {};
  }
}

export function writeNames(names: Record<string, string>): void {
  try {
    localStorage.setItem(NAMES_KEY, JSON.stringify(names));
  } catch {
    /* not remembered */
  }
}

export function saveName(id: string, name: string): Record<string, string> {
  const names = readNames();
  if (name.trim()) names[id] = name.trim().slice(0, 120);
  else delete names[id];
  writeNames(names);
  touchShared();
  return names;
}

const when = (i: Item) => i.meta?.released ?? i.dateFinished;

export function findUniverses(items: readonly Item[], names: Record<string, string> = {}): Universe[] {
  const live = items.filter((i) => i.deletedAt === undefined);
  const byId = new Map(live.map((i) => [i.id, i]));
  const parent = new Map<string, string>(live.map((i) => [i.id, i.id]));
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  for (const i of live) {
    for (const l of i.links ?? []) {
      if (!JOINS.includes(l.kind) || !byId.has(l.to)) continue;
      const a = find(i.id);
      const b = find(l.to);
      if (a !== b) parent.set(a < b ? b : a, a < b ? a : b);
    }
  }
  const sets = new Map<string, Item[]>();
  for (const i of live) {
    const r = find(i.id);
    sets.set(r, [...(sets.get(r) ?? []), i]);
  }
  const out: Universe[] = [];
  for (const members of sets.values()) {
    if (members.length < 2) continue;
    const sortedItems = [...members].sort((a, b) => when(a).localeCompare(when(b)) || a.title.localeCompare(b.title));
    const id = members.map((m) => m.id).sort()[0]!;
    out.push({
      id,
      name: names[id] ?? suggestName(sortedItems.map((m) => m.title)),
      items: sortedItems,
      types: [...new Set(sortedItems.map((m) => m.type))],
      done: sortedItems.filter((m) => m.status === 'finished' || m.status === 'revisiting').length,
      minutes: Math.round(sortedItems.reduce((n, m) => n + (m.status === 'want' ? 0 : wordsOf(m) / 250 + minutesWatched(m)), 0)),
    });
  }
  return out.sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name));
}

/** The id a universe gets once its members change (the smallest member id). */
export const universeIdOf = (ids: readonly string[]): string | undefined => [...ids].sort()[0];

/** Keeps a name you gave a universe when its id changes because members came or went. */
export function moveName(from: string, to: string | undefined): Record<string, string> {
  const names = readNames();
  if (!to || from === to || !names[from]) return names;
  const name = names[from]!;
  saveName(from, '');
  return saveName(to, name);
}

/** Members of the universe this item is directly joined to (the links to undo to take it out). */
export function joinedTo(item: Item, members: readonly Item[]): string[] {
  const ids = new Set(members.map((m) => m.id));
  const mine = (item.links ?? []).filter((l) => JOINS.includes(l.kind) && ids.has(l.to)).map((l) => l.to);
  const theirs = members.filter((m) => m.id !== item.id && (m.links ?? []).some((l) => l.to === item.id && JOINS.includes(l.kind))).map((m) => m.id);
  return [...new Set([...mine, ...theirs])];
}

/** Things that could join: not deleted, not already in it. Title or creator match (old tags still count), at most `max`. */
export function candidates(items: readonly Item[], exclude: ReadonlySet<string>, query: string, max = 8): Item[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return items
    .filter((i) => i.deletedAt === undefined && !exclude.has(i.id))
    .filter((i) => [i.title, i.creator ?? '', ...i.tags].some((s) => s.toLowerCase().includes(q)))
    .sort((a, b) => Number(!a.title.toLowerCase().startsWith(q)) - Number(!b.title.toLowerCase().startsWith(q)) || a.title.localeCompare(b.title))
    .slice(0, max);
}
