/** What's missing across the library, in words people use: "12 books without a word count". */
import { needsAnimated, needsEpisodes, vagueGenre } from './findCover';
import type { Item } from './model';

export type MissingKey = 'cover' | 'category' | 'book-length' | 'words' | 'film-length' | 'episodes' | 'episode-length' | 'animated';

export interface MissingLine {
  key: MissingKey;
  count: number;
  text: string;
  /** Which things this is about, so they can be listed. */
  ids: string[];
  /** You've said this one doesn't matter: it stays listed but doesn't count. */
  ignored: boolean;
}

const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

/** Lines you've chosen to ignore aren't counted in `total` (things missing something that matters). */
export function missingSummary(
  items: readonly Item[],
  ignored: readonly MissingKey[] = [],
  ignoredIds: readonly string[] = [],
): { lines: MissingLine[]; total: number; ignoredItems: string[] } {
  const skip = new Set(ignoredIds);
  const all = items.filter((i) => !i.deletedAt);
  const live = all.filter((i) => !skip.has(i.id));
  const rules: [MissingLine['key'], (i: Item) => boolean, (k: number) => string][] = [
    ['book-length', (i) => i.type === 'book' && !i.words, (k) => `${n(k, 'book', 'books')} without a word count`],
    ['words', (i) => (i.type === 'fanfiction' || i.type === 'article') && !i.words, (k) => `${n(k, 'story or article', 'stories and articles')} without a word count`],
    ['film-length', (i) => i.type === 'movie' && !i.minutes, (k) => `${n(k, 'film', 'films')} without a running time`],
    ['episodes', needsEpisodes, (k) => `${n(k, 'series', 'series')} without the number of episodes`],
    ['episode-length', (i) => i.type === 'series' && !i.minutes, (k) => `${n(k, 'series', 'series')} without an episode length`],
    ['animated', needsAnimated, (k) => `${n(k, 'film or series', 'films and series')} not marked animated or not`],
    ['category', (i) => !i.genre || vagueGenre(i), (k) => `${n(k, 'thing', 'things')} without a category`],
    ['cover', (i) => !i.cover, (k) => `${n(k, 'thing', 'things')} without a cover`],
  ];
  const any = new Set<string>();
  const lines: MissingLine[] = [];
  for (const [key, test, text] of rules) {
    const hit = live.filter(test);
    const off = ignored.includes(key);
    if (!off) hit.forEach((i) => any.add(i.id));
    if (hit.length) lines.push({ key, count: hit.length, text: text(hit.length), ids: hit.map((i) => i.id), ignored: off });
  }
  // Single things you've set aside that still miss something.
  const ignoredItems = all.filter((i) => skip.has(i.id) && rules.some(([, test]) => test(i))).map((i) => i.id);
  return { lines, total: any.size, ignoredItems };
}

const DISMISS_KEY = 'consumed:missing-dismissed';

/** The shelf notice stays hidden after "Ignore" until more things are missing than then. */
export function noticeDismissedAt(): number {
  const v = Number(localStorage.getItem(DISMISS_KEY));
  return Number.isFinite(v) ? v : 0;
}
export function dismissNotice(total: number): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(total));
  } catch {
    /* not remembered */
  }
}

/** Asks Settings to scroll to the missing-details card when it opens. */
export const GOTO_KEY = 'consumed:goto';
