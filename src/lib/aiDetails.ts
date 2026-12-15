/**
 * Asks the AI model (Gemma by default) for details no database had: category,
 * pages, word count, episodes, minutes. Nothing is saved here: the answers come
 * back as suggestions for you to approve. Every value is checked first.
 */
import { AIError, ask, isReady, type AISettings } from './ai';
import { ALL_GENRES, canonicalGenre } from './genres';
import { needsAnimated, needsEpisodes, vagueGenre } from './findCover';
import { LENGTH_FIELDS, TYPE_LABELS, type Item } from './model';
import type { MissingKey } from './missing';

export type DetailField = 'genre' | 'pages' | 'words' | 'episodes' | 'minutes' | 'animated';
export type DetailValues = Partial<{ genre: string; pages: number; words: number; episodes: number; minutes: number; animated: boolean }>;
export interface Suggestion {
  item: Item;
  values: DetailValues;
}

export const FIELD_LABELS: Record<DetailField, string> = {
  genre: 'Genre', pages: 'Pages', words: 'Words', episodes: 'Episodes', minutes: 'Minutes', animated: 'Animated',
};

const BATCH = 10;
const PARALLEL = 3;

/** What's missing on an item that a model could know. */
export function missingFields(i: Item): DetailField[] {
  if (i.deletedAt) return [];
  const out: DetailField[] = [];
  if (!i.genre || vagueGenre(i)) out.push('genre');
  const len = LENGTH_FIELDS[i.type];
  // Word count is what matters; pages only come along when that's missing too.
  if (len.includes('pages') && !i.pages && !i.words) out.push('pages');
  if (len.includes('words') && !i.words) out.push('words');
  // "Episodes" counts episodes watched: only finished ones (without the tracker) get the full count.
  if (len.includes('episodes') && needsEpisodes(i)) out.push('episodes');
  if (len.includes('minutes') && !i.minutes) out.push('minutes');
  if (needsAnimated(i)) out.push('animated');
  return out;
}

/** Which line in "Missing details" a gap belongs to, so the ones you've ignored can be skipped. */
export function missingKeyOf(i: Item, f: DetailField): MissingKey {
  if (f === 'genre') return 'category';
  if (f === 'pages' || f === 'words') return i.type === 'book' ? 'book-length' : 'words';
  if (f === 'minutes') return i.type === 'movie' ? 'film-length' : 'episode-length';
  return f;
}

/** Gaps still worth asking about: not on an ignored line, not on a thing you've set aside. */
export function wantedFields(i: Item, ignoredKeys: readonly MissingKey[] = [], ignoredIds: readonly string[] = []): DetailField[] {
  if (ignoredIds.includes(i.id)) return [];
  return missingFields(i).filter((f) => !ignoredKeys.includes(missingKeyOf(i, f)));
}

/** A sensible top for each number, by type, so a confused answer can't slip through. */
export function maxFor(field: Exclude<DetailField, 'genre' | 'animated'>, type: Item['type']): number {
  if (field === 'pages') return 5_000;
  if (field === 'words') return type === 'article' ? 200_000 : 5_000_000;
  if (field === 'episodes') return 2_000;
  return type === 'movie' ? 600 : 300; // minutes: a film, or one episode
}

/** The exact text sent: titles, types and creators only. */
export function buildDetailsPrompt(batch: { item: Item; fields: DetailField[] }[], extra: string[] = []): string {
  const cats = [...new Set([...ALL_GENRES, ...extra])].join(', ');
  const lines = batch.map(({ item: i, fields }, n) =>
    `${n + 1}. [${TYPE_LABELS[i.type]}] ${i.title.slice(0, 200)}${i.creator ? ` — ${i.creator.slice(0, 100)}` : ''} | needs: ${fields.join(', ')}`);
  return [
    'For each item below, give only the fields it needs.',
    `genre: one of these, the most exact one that fits: ${cats}.`,
    'pages: printed page count. words: total word count. episodes: number of episodes aired so far, not counting announced seasons that have not started (for a season, that season only).',
    'minutes: for a film its running time; for a series or podcast the usual length of one episode.',
    'animated: true if it is animated (cartoon, anime, stop-motion), false if it is live action.',
    'Numbers are plain integers. Leave out any field you are not fairly sure of.',
    'Reply with JSON only, no other text, like {"1": {"genre": "Fantasy", "words": 98000}, "2": {"episodes": 10, "minutes": 22, "animated": true}}.',
    '',
    ...lines,
  ].join('\n');
}

/** Reads the reply: only asked-for fields, only valid values. */
export function parseDetailsReply(text: string, batch: { item: Item; fields: DetailField[] }[], extra: string[] = []): Map<number, DetailValues> {
  const out = new Map<number, DetailValues>();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start || end - start > 100_000) return out;
  let data: unknown;
  try {
    data = JSON.parse(text.slice(start, end + 1));
  } catch {
    return out;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return out;
  for (const [k, raw] of Object.entries(data)) {
    if (!/^\d{1,3}$/.test(k) || typeof raw !== 'object' || raw === null || Array.isArray(raw)) continue;
    const n = Number(k) - 1;
    const entry = batch[n];
    if (!entry) continue;
    const v: DetailValues = {};
    for (const f of entry.fields) {
      const x = (raw as Record<string, unknown>)[f];
      if (f === 'genre') {
        const g = typeof x === 'string' && x.length <= 60 ? canonicalGenre(x, extra) : undefined;
        if (g) v.genre = g;
      } else if (f === 'animated') {
        if (x === true || x === 'true' || x === 'yes') v.animated = true;
        else if (x === false || x === 'false' || x === 'no') v.animated = false;
      } else {
        const num = typeof x === 'number' ? x : typeof x === 'string' && /^\d{1,8}$/.test(x.replace(/[ ,]/g, '')) ? Number(x.replace(/[ ,]/g, '')) : NaN;
        if (Number.isFinite(num) && num >= 1 && num <= maxFor(f, entry.item.type)) v[f] = Math.round(num);
      }
    }
    if (Object.keys(v).length) out.set(n, v);
  }
  return out;
}

/** Asks in batches; returns suggestions for you to look over. */
export async function suggestDetails(
  s: AISettings,
  items: readonly Item[],
  extra: string[] = [],
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
  f: typeof fetch = fetch,
  fieldsFor: (i: Item) => DetailField[] = missingFields,
): Promise<Suggestion[]> {
  if (!isReady(s)) throw new AIError('Set up Gemma in Settings first.');
  const todo = items.map((item) => ({ item, fields: fieldsFor(item) })).filter((x) => x.fields.length);
  const batches: (typeof todo)[] = [];
  for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
  const results: Suggestion[][] = batches.map(() => []);
  let next = 0;
  let done = 0;
  let firstError: unknown = null;
  // A few batches at once: each can take Gemma half a minute.
  const worker = async () => {
    while (next < batches.length && !signal?.aborted) {
      const k = next++;
      const batch = batches[k]!;
      try {
        const reply = await ask(s, buildDetailsPrompt(batch, extra), f);
        for (const [n, values] of parseDetailsReply(reply, batch, extra)) results[k]!.push({ item: batch[n]!.item, values });
      } catch (e) {
        firstError ??= e;
      }
      done += batch.length;
      onProgress?.(done, todo.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, batches.length) }, worker));
  const out = results.flat();
  // Keep what came back; only fail outright if nothing did.
  if (!out.length && firstError) throw firstError;
  return out;
}
