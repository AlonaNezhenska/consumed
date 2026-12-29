/**
 * Groups: things that belong together on the shelf, like Adventure Time,
 * Distant Lands and Fionna & Cake, standing as one stack. You make them,
 * split them and combine them; nothing about the items themselves changes.
 * An item is in at most one group.
 *
 * Like items, groups from files (backups, sync) are checked field by field.
 */

export interface Group {
  id: string;
  name: string;
  /** Members, in the order they're shown. */
  itemIds: string[];
  /** Its own cover image… */
  cover?: Blob;
  /** …or a member's cover. */
  coverFrom?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export const MAX_GROUP_NAME = 120;
export const MAX_GROUP_ITEMS = 500;
export const MAX_GROUPS = 2000;

const ID_RE = /^[0-9a-z-]{1,64}$/i;

const nameOf = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t && t.length <= MAX_GROUP_NAME ? t : null;
};

export const cleanName = (v: unknown, fallback = 'Collection') => nameOf(v) ?? fallback;

/** A group from a file, checked; null if it isn't one. Covers come in as data URLs. */
export function cleanGroup(raw: unknown, toBlob: (v: unknown) => Blob | null, now = Date.now()): Group | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const allowed = new Set(['id', 'name', 'itemIds', 'cover', 'coverFrom', 'createdAt', 'updatedAt', 'deletedAt']);
  if (Object.keys(o).some((k) => !allowed.has(k))) return null;
  const name = nameOf(o.name);
  if (typeof o.id !== 'string' || !ID_RE.test(o.id) || !name || !Array.isArray(o.itemIds)) return null;
  const time = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= now + 86_400_000;
  if (!time(o.createdAt) || !time(o.updatedAt) || (o.deletedAt !== undefined && !time(o.deletedAt))) return null;
  const itemIds = [...new Set(o.itemIds.filter((x): x is string => typeof x === 'string' && ID_RE.test(x)).map((x) => x.toLowerCase()))].slice(0, MAX_GROUP_ITEMS);
  const g: Group = { id: o.id.toLowerCase(), name, itemIds, createdAt: o.createdAt as number, updatedAt: o.updatedAt as number };
  if (o.deletedAt !== undefined) g.deletedAt = o.deletedAt as number;
  if (o.cover !== undefined) {
    const blob = toBlob(o.cover);
    if (!blob) return null;
    g.cover = blob;
  }
  if (typeof o.coverFrom === 'string' && ID_RE.test(o.coverFrom) && itemIds.includes(o.coverFrom.toLowerCase())) g.coverFrom = o.coverFrom.toLowerCase();
  return g;
}

/**
 * Makes a set of groups consistent with the library: members that no longer
 * exist are dropped, an item claimed by two groups stays in the newer one,
 * and groups left with nobody are deleted. Returns only the groups that changed.
 */
export function settle(groups: readonly Group[], liveItemIds: ReadonlySet<string>, now = Date.now()): Group[] {
  const changed = new Map<string, Group>();
  const owner = new Map<string, string>();
  const live = groups.filter((g) => !g.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt);
  for (const g of live) {
    const keep = g.itemIds.filter((id) => liveItemIds.has(id) && !owner.has(id));
    for (const id of keep) owner.set(id, g.id);
    if (keep.length === 0) {
      changed.set(g.id, { ...g, itemIds: [], deletedAt: now, updatedAt: now });
    } else if (keep.length !== g.itemIds.length) {
      const next: Group = { ...g, itemIds: keep, updatedAt: now };
      if (next.coverFrom && !keep.includes(next.coverFrom)) delete next.coverFrom;
      changed.set(g.id, next);
    }
  }
  return [...changed.values()];
}

/** item id → its group, for live groups. */
export function groupIndex(groups: readonly Group[]): Map<string, Group> {
  const m = new Map<string, Group>();
  for (const g of groups) if (!g.deletedAt) for (const id of g.itemIds) if (!m.has(id)) m.set(id, g);
  return m;
}

/** A collection as it stands on one shelf: all of it, or only the part that belongs there. */
export interface Stack {
  group: Group;
  /** What this stack holds, in the collection's order. */
  ids: string[];
  /** Part of the collection stands on another shelf. */
  part: boolean;
}

/**
 * Where collections stand: the first shown member of each stack → the stack.
 * With `shelfOf`, a collection whose finished things belong on different
 * shelves gets a stack on each, holding only what belongs there.
 */
export function standStacks(
  groups: readonly Group[],
  finishedIds: ReadonlySet<string>,
  shownIds: ReadonlySet<string>,
  shelfOf?: (id: string) => string,
): Map<string, Stack> {
  const out = new Map<string, Stack>();
  const add = (group: Group, ids: string[], part: boolean) => {
    // One thing alone is no stack: it stands there as itself, under its own title.
    if (ids.length < 2) return;
    const first = ids.find((id) => shownIds.has(id));
    if (first) out.set(first, { group, ids, part });
  };
  for (const g of groups) {
    if (g.deletedAt) continue;
    // Decided by everything finished, not by what the filters show, so a stack doesn't change size while filtering.
    const shelves = new Set(shelfOf ? g.itemIds.filter((id) => finishedIds.has(id)).map(shelfOf) : []);
    if (shelves.size < 2) add(g, g.itemIds, false);
    else for (const s of shelves) add(g, g.itemIds.filter((id) => shelfOf!(id) === s), true);
  }
  return out;
}

/** Last write wins per group, like items. Returns what to save locally and whether the file needs writing. */
export function mergeGroups(local: readonly Group[], remote: readonly Group[]): { merged: Group[]; toSave: Group[]; remoteChanged: boolean } {
  const byId = new Map(local.map((g) => [g.id, g]));
  const toSave: Group[] = [];
  let remoteChanged = false;
  const seen = new Set<string>();
  for (const r of remote) {
    seen.add(r.id);
    const l = byId.get(r.id);
    if (!l || r.updatedAt > l.updatedAt) {
      byId.set(r.id, r);
      toSave.push(r);
    } else if (l.updatedAt > r.updatedAt) {
      remoteChanged = true;
    }
  }
  if (local.some((g) => !seen.has(g.id))) remoteChanged = true;
  return { merged: [...byId.values()], toSave, remoteChanged };
}

/** A name for a new group from its members: what their titles share ("Adventure Time"), or the first title. */
export function suggestName(titles: readonly string[]): string {
  const clean = titles.map((t) => t.trim()).filter(Boolean);
  if (!clean.length) return 'Collection';
  const first = clean[0]!;
  let n = first.length;
  for (const t of clean.slice(1)) {
    let i = 0;
    while (i < n && i < t.length && t[i]!.toLowerCase() === first[i]!.toLowerCase()) i++;
    n = i;
  }
  const shared = first.slice(0, n).replace(/[\s:,.\-–—(]+$/, '').trim();
  // Only a whole-word start counts ("Adventure Time", not "Adv").
  const whole = shared.length >= 3 && (n === first.length || /[\s:,.\-–—(]/.test(first[n] ?? ''));
  return cleanName(whole ? shared : first.split(/[:(\-–—]/)[0], 'Collection');
}

/** Groups from the other copy, with members under the ids they have here. */
export function realias(groups: Group[], aliases: ReadonlyMap<string, string>): Group[] {
  if (!aliases.size) return groups;
  return groups.map((g) => ({
    ...g,
    itemIds: [...new Set(g.itemIds.map((id) => aliases.get(id) ?? id))],
    ...(g.coverFrom ? { coverFrom: aliases.get(g.coverFrom) ?? g.coverFrom } : {}),
  }));
}
