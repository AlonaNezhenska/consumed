/**
 * Things that are in the library twice, as happens when two copies of a
 * library are joined: the same title again, or a whole show beside its
 * seasons. Only found and suggested here; nothing goes without a yes.
 */
import { addToGroup, getItem, linkItems, listGroups, restore, softDelete, updateItem } from './db';
import { groupIndex, type Group } from './groups';
import { fold } from './library';
import { type Item, type ItemInput } from './model';

export interface Double {
  /** What stays. Null when a show's seasons stay instead. */
  keep: Item | null;
  extra: Item;
}

const SEASON = /^(.+?)[\s:,–—-]+(?:season|сезон)\s*\d+$/iu;
const name = (i: Item) => `${i.type}|${fold(i.title).replace(/\s*([:,])\s*/g, '$1 ').replace(/\s+/g, ' ').trim()}`;
/** Two books can share a title; the same book has the same author. */
const clash = (a: Item, b: Item) =>
  (a.type === 'book' || a.type === 'fanfiction') && !!a.creator && !!b.creator && fold(a.creator) !== fold(b.creator);

/** How much of yours is in it: the fullest copy stays. */
const worth = (i: Item, grouped: boolean) =>
  (i.notebook?.length ? 32 : 0) + (i.rating ? 16 : 0) + (i.note ? 8 : 0) + (i.cover ? 4 : 0) + (grouped ? 2 : 0) + (i.links?.length ? 1 : 0);

export function findDoubles(items: readonly Item[], groups: readonly Group[] = []): Double[] {
  const live = items.filter((i) => i.deletedAt === undefined);
  const inGroup = groupIndex(groups);
  const best = (a: Item, b: Item) => worth(b, inGroup.has(b.id)) - worth(a, inGroup.has(a.id)) || a.createdAt - b.createdAt || a.id.localeCompare(b.id);
  const out: Double[] = [];
  const same = new Map<string, Item[]>();
  for (const i of live) same.set(name(i), [...(same.get(name(i)) ?? []), i]);
  for (const list of same.values()) {
    const left = [...list].sort(best);
    while (left.length > 1) {
      const keep = left.shift()!;
      for (const extra of left.filter((x) => !clash(keep, x))) {
        out.push({ keep, extra });
        left.splice(left.indexOf(extra), 1);
      }
    }
  }
  const gone = new Set(out.map((d) => d.extra.id));
  const seasons = new Map<string, number>();
  for (const i of live) {
    const show = !gone.has(i.id) && i.type === 'series' ? SEASON.exec(i.title)?.[1] : undefined;
    if (show) seasons.set(fold(show), (seasons.get(fold(show)) ?? 0) + 1);
  }
  for (const i of live) {
    // Anything you wrote about the show itself makes it more than an extra.
    if (i.type === 'series' && !gone.has(i.id) && (seasons.get(fold(i.title)) ?? 0) > 1 && !i.notebook?.length && !i.note && !i.rating) out.push({ keep: null, extra: i });
  }
  return out;
}

const FILL = ['creator', 'genre', 'rating', 'note', 'pages', 'words', 'minutes', 'episodes', 'meta', 'moods', 'seasons', 'audiobook', 'animated', 'cover', 'notebook'] as const;

/** Joins each extra into the one that stays, then moves it to Recently deleted. Returns a way back. */
export async function tidyDoubles(list: readonly Double[]): Promise<() => Promise<void>> {
  const now = new Map(list.filter((d) => d.keep).map((d) => [d.extra.id, d.keep!.id]));
  const gone = new Set(list.map((d) => d.extra.id));
  for (const { keep, extra } of list) {
    if (keep) {
      const mine = (await getItem(keep.id))!;
      const add = Object.fromEntries(FILL.filter((k) => (mine[k] === undefined || mine[k] === '') && extra[k] !== undefined).map((k) => [k, extra[k]]));
      const tags = [...new Set([...mine.tags, ...extra.tags])];
      if (Object.keys(add).length || tags.length > mine.tags.length) await updateItem(keep.id, { ...mine, ...add, tags } as ItemInput);
      for (const l of extra.links ?? []) {
        const to = now.get(l.to) ?? l.to;
        const linked = (await getItem(keep.id))?.links?.some((x) => x.to === to);
        if (to !== keep.id && !gone.has(to) && !linked) await linkItems(keep.id, to, l.kind);
      }
      const at = groupIndex(await listGroups());
      if (at.has(extra.id) && !at.has(keep.id)) await addToGroup(at.get(extra.id)!.id, [keep.id]);
    }
    await softDelete(extra.id);
  }
  return async () => {
    for (const { extra } of list) await restore(extra.id);
  };
}
