/**
 * Pure helpers for the library screen: grouping, search, filters and
 * match highlighting. No DOM, no storage, so they are easy to test.
 */
import { mainGenre } from './genres';
import { KIND_LABELS, STATUS_LABELS, kindOf, type Item, type ItemStatus, type Kind } from './model';

export interface MonthGroup {
  /** YYYY-MM */
  key: string;
  label: string;
  items: Item[];
}

const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return monthFormat.format(new Date(Date.UTC(y, m - 1, 1)));
}

/** Groups items (already sorted newest first) under month headings. */
export function groupByMonth(items: Item[]): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const item of items) {
    const key = item.dateFinished.slice(0, 7);
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      group = { key, label: monthLabel(key), items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

export interface Filters {
  query: string;
  types: Kind[];
  statuses: ItemStatus[];
  years: string[];
}

export const emptyFilters = (): Filters => ({ query: '', types: [], statuses: [], years: [] });

export function isFiltering(f: Filters): boolean {
  return f.query.trim() !== '' || f.types.length > 0 || f.statuses.length > 0 || f.years.length > 0;
}

/** Lowercase and strip accents, so "pokemon" finds "Pokémon". */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Words about an item that count once typed nearly whole, so "fin" doesn't find everything finished. */
const labelsOf = (i: Item) => [KIND_LABELS[kindOf(i)], STATUS_LABELS[i.status], ...(i.moods ?? []), ...(i.audiobook ? ['Audiobook'] : []), ...(i.animated ? ['Animated'] : [])];

/**
 * Every word typed has to be found somewhere: title, person, genre, note,
 * what's written in its notebook, the original title, its collection, or its
 * type, status or mood.
 */
export function matchesQuery(item: Item, query: string, collection?: string): boolean {
  const q = fold(query.trim());
  if (q === '') return true;
  const o = item.meta?.original;
  const written = (item.notebook ?? []).flatMap((p) => p.blocks.map((b) => (b.kind === 'text' ? b.runs.map((r) => r.t).join('') : '')));
  const text = [item.title, item.creator, item.note, o?.title, o?.creator, collection, item.genre, item.genre && mainGenre(item.genre), ...item.tags, ...written]
    .filter((t): t is string => !!t)
    .map(fold);
  if (text.some((t) => t.includes(q))) return true;
  const labels = labelsOf(item).map(fold);
  const isLabel = (w: string) => w.length >= 4 && labels.some((l) => l.startsWith(w) || l.split(' ').some((x) => x.startsWith(w)) || `${l}s` === w);
  return isLabel(q) || q.split(/\s+/).every((w) => text.some((t) => t.includes(w)) || isLabel(w));
}

/** Within a group (types, statuses, years) any chip matches; across groups all must. */
export function applyFilters(items: Item[], f: Filters, collectionOf: (item: Item) => string | undefined = () => undefined): Item[] {
  return items.filter(
    (item) =>
      (f.types.length === 0 || f.types.includes(kindOf(item))) &&
      (f.statuses.length === 0 || f.statuses.includes(item.status)) &&
      (f.years.length === 0 || f.years.includes(item.dateFinished.slice(0, 4))) &&
      matchesQuery(item, f.query, f.query ? collectionOf(item) : undefined),
  );
}

/** Distinct years present, newest first. */
export function yearsOf(items: Item[]): string[] {
  return [...new Set(items.map((i) => i.dateFinished.slice(0, 4)))].sort().reverse();
}

export interface Segment {
  text: string;
  match: boolean;
}

/**
 * Splits text into plain and matching parts, so the UI can wrap matches in
 * <mark> with normal text rendering. Never produces HTML.
 */
export function highlight(text: string, query: string): Segment[] {
  const q = fold(query.trim());
  if (q === '') return [{ text, match: false }];
  // fold() can change length (e.g. "é" -> "e" + mark removed), so map positions
  // character by character instead of slicing the folded string.
  const chars = [...text];
  const folded = chars.map((c) => fold(c));
  const segments: Segment[] = [];
  let plain = '';
  let i = 0;
  while (i < chars.length) {
    let j = i;
    let acc = '';
    while (j < chars.length && acc.length < q.length) acc += folded[j++];
    if (acc === q) {
      if (plain) segments.push({ text: plain, match: false });
      plain = '';
      segments.push({ text: chars.slice(i, j).join(''), match: true });
      i = j;
    } else {
      plain += chars[i];
      i++;
    }
  }
  if (plain) segments.push({ text: plain, match: false });
  return segments;
}

/** A short piece of a long text around the first match, for showing note hits. */
export function snippet(text: string, query: string, radius = 40): string | null {
  const q = fold(query.trim());
  if (q === '') return null;
  const at = fold(text).indexOf(q);
  if (at < 0) return null;
  const start = Math.max(0, at - radius);
  const end = Math.min(text.length, at + q.length + radius);
  return (start > 0 ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
}

export const RETENTION_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

/** Whole days left before a deleted item is removed for good (at least 0). */
export function daysLeft(deletedAt: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((deletedAt + RETENTION_DAYS * DAY - now) / DAY));
}

export function isExpired(deletedAt: number, now = Date.now()): boolean {
  return now - deletedAt >= RETENTION_DAYS * DAY;
}
