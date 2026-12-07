/**
 * Looking back: year grid, stats, monthly recap and "on this day".
 * Pure functions; only finished items count.
 */
import { ITEM_TYPES, TYPE_LABELS, type Item, type ItemType } from './model';

export const finished = (items: Item[]) => items.filter((i) => i.status === 'finished' && i.deletedAt === undefined);

/** YYYY-MM-DD → finished items that day, for one year. */
export function dayMap(items: Item[], year: number): Map<string, Item[]> {
  const map = new Map<string, Item[]>();
  for (const i of finished(items)) {
    if (!i.dateFinished.startsWith(`${year}-`)) continue;
    const list = map.get(i.dateFinished) ?? [];
    list.push(i);
    map.set(i.dateFinished, list);
  }
  return map;
}

export function yearsWithData(items: Item[], current: number): number[] {
  const ys = new Set(finished(items).map((i) => Number(i.dateFinished.slice(0, 4))));
  ys.add(current);
  return [...ys].sort((a, b) => b - a);
}

/** Weeks of a month for a calendar, Monday first. null = padding. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function inYear(items: Item[], year: number): Item[] {
  return finished(items).filter((i) => i.dateFinished.startsWith(`${year}-`));
}

export function countsByType(items: Item[]): { type: ItemType; count: number }[] {
  return ITEM_TYPES.map((type) => ({ type, count: items.filter((i) => i.type === type).length }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count);
}

/** 12 counts, January first. */
export function countsByMonth(items: Item[]): number[] {
  const out = Array<number>(12).fill(0);
  for (const i of items) out[Number(i.dateFinished.slice(5, 7)) - 1]!++;
  return out;
}

function top(values: string[], n: number): { name: string; count: number }[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const v of values) {
    const key = v.toLowerCase();
    const entry = counts.get(key) ?? { name: v, count: 0 };
    entry.count++;
    counts.set(key, entry);
  }
  return [...counts.values()].filter((e) => e.count > 0).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, n);
}

export const topTags = (items: Item[], n = 5) => top(items.flatMap((i) => i.tags), n);
export const topCreators = (items: Item[], n = 5) =>
  top(items.flatMap((i) => (i.creator ? [i.creator] : [])), n).filter((c) => c.count > 1);

const PLURAL: Record<ItemType, [string, string]> = {
  book: ['book', 'books'], movie: ['film', 'films'], series: ['series', 'series'],
  podcast: ['podcast', 'podcasts'], article: ['article', 'articles'], game: ['game', 'games'],
  album: ['album', 'albums'], course: ['course', 'courses'], other: ['other thing', 'other things'],
};

export const countLabel = (type: ItemType, n: number) => `${n} ${PLURAL[type][n === 1 ? 0 : 1]}`;

export interface Recap {
  /** YYYY-MM */
  key: string;
  month: string;
  total: number;
  counts: { type: ItemType; count: number }[];
  topTag?: string;
  sentence: string;
  titles: string[];
}

const monthName = (key: string, style: 'long' | 'short' = 'long') => {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return new Intl.DateTimeFormat(undefined, { month: style, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
};

/** "November: 3 books, 5 films, mostly sci-fi" */
export function monthRecap(items: Item[], key: string): Recap {
  const list = finished(items).filter((i) => i.dateFinished.startsWith(`${key}-`));
  const counts = countsByType(list);
  const tag = topTags(list, 1)[0];
  const month = monthName(key);
  const parts = counts.map((c) => countLabel(c.type, c.count));
  const topTag = tag && tag.count > 1 ? tag.name : undefined;
  const sentence = list.length === 0
    ? `${month}: a quiet month.`
    : `${month}: ${parts.join(', ')}${topTag ? `, mostly ${topTag}` : ''}.`;
  return { key, month, total: list.length, counts, ...(topTag ? { topTag } : {}), sentence, titles: list.map((i) => i.title) };
}

/** Months (YYYY-MM) that have finished items, newest first. */
export function recapMonths(items: Item[]): string[] {
  return [...new Set(finished(items).map((i) => i.dateFinished.slice(0, 7)))].sort().reverse();
}

/** Items finished on this calendar day in earlier years, most recent year first. */
export function onThisDay(items: Item[], today: string): { yearsAgo: number; item: Item }[] {
  const md = today.slice(5);
  const year = Number(today.slice(0, 4));
  return finished(items)
    .filter((i) => i.dateFinished.slice(5) === md && Number(i.dateFinished.slice(0, 4)) < year)
    .map((item) => ({ yearsAgo: year - Number(item.dateFinished.slice(0, 4)), item }))
    .sort((a, b) => a.yearsAgo - b.yearsAgo);
}

export const typeLabel = (t: ItemType) => TYPE_LABELS[t];
export { monthName };
