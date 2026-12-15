/**
 * The consumed data model. See docs/DATA_MODEL.md.
 *
 * Validation is allowlist-based: anything outside the expected shape is
 * rejected, never "cleaned up". Error messages are fixed strings and never
 * echo the input back.
 */
import type { Page } from './notebook/page';
import { cleanLinks, cleanMeta, type ItemLink, type ItemMeta } from './meta';
import { cleanSeasons, progressOf, type Season } from './episodes';

export const SCHEMA_VERSION = 4;

export const ITEM_TYPES = [
  'book',
  'fanfiction',
  'movie',
  'series',
  'podcast',
  'article',
  'game',
  'album',
  'course',
  'other',
] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export const ITEM_STATUSES = ['finished', 'in_progress', 'abandoned', 'want', 'revisiting'] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

/** Human labels, kept next to the values so the UI stays consistent. */
export const TYPE_LABELS: Record<ItemType, string> = {
  book: 'Book',
  fanfiction: 'Fan fiction',
  movie: 'Movie',
  series: 'Series',
  podcast: 'Podcast',
  article: 'Article',
  game: 'Game',
  album: 'Album',
  course: 'Course',
  other: 'Other',
};

/** Decorative only; always shown next to the text label. */
export const TYPE_ICONS: Record<ItemType, string> = {
  book: '📖', fanfiction: '✍️', movie: '🎬', series: '📺', podcast: '🎧', article: '📰',
  game: '🎮', album: '💿', course: '🎓', other: '✨',
};

export const STATUS_LABELS: Record<ItemStatus, string> = {
  finished: 'Finished',
  in_progress: 'In progress',
  abandoned: 'Stopped',
  want: 'Want to try',
  revisiting: 'Revisiting',
};

/** Finished before: on the shelf and in the totals (a re-read, a rewatch). */
export const DONE_STATUSES: readonly ItemStatus[] = ['finished', 'revisiting'];
/** Being read, watched or played right now. */
export const ACTIVE_STATUSES: readonly ItemStatus[] = ['in_progress', 'revisiting'];

/** How something felt. A short fixed list, so filtering by mood works across the library. */
export const MOODS = [
  'cozy', 'funny', 'heartwarming', 'romantic', 'hopeful', 'inspiring', 'relaxing', 'nostalgic',
  'thought-provoking', 'sad', 'bittersweet', 'tense', 'dark', 'scary', 'intense', 'adventurous', 'weird', 'mind-blowing',
] as const;
export type Mood = (typeof MOODS)[number];
export const MOOD_ICONS: Record<Mood, string> = {
  cozy: '🧸', funny: '😂', heartwarming: '🥹', romantic: '💞', hopeful: '🌱', inspiring: '✨', relaxing: '🌿', nostalgic: '📼',
  'thought-provoking': '🤔', sad: '😢', bittersweet: '🍋', tense: '😬', dark: '🌑', scary: '👻', intense: '🔥', adventurous: '🧭', weird: '🌀', 'mind-blowing': '🤯',
};
export const MAX_MOODS = 5;

/** Types that can be marked Animated. */
export const ANIMATED_TYPES: readonly ItemType[] = ['movie', 'series'];

/** Types that can be followed episode by episode. */
export const EPISODIC: readonly ItemType[] = ['series', 'podcast'];

export const LIMITS = {
  title: 200,
  creator: 200,
  note: 5000,
  tag: 40,
  tags: 20,
  genre: 40,
} as const;

/** Rough words on a printed page, used when only the page count is known. */
export const WORDS_PER_PAGE = 250;

/** Which length fields make sense for each type. Others are dropped on save. */
export const LENGTH_FIELDS: Record<ItemType, readonly ('pages' | 'words' | 'minutes' | 'episodes' | 'audiobook')[]> = {
  book: ['pages', 'words', 'audiobook'],
  fanfiction: ['words'],
  article: ['words'],
  movie: ['minutes'],
  series: ['episodes', 'minutes'],
  podcast: ['episodes', 'minutes'],
  game: [], album: [], course: [], other: [],
};

const NUMBER_LIMITS = { pages: 100_000, words: 50_000_000, minutes: 100_000, episodes: 10_000 } as const;


export interface Item {
  id: string;
  type: ItemType;
  title: string;
  creator?: string;
  status: ItemStatus;
  /** Calendar date as YYYY-MM-DD (no time zone surprises). */
  dateFinished: string;
  /** Whole number 1–5, or absent. */
  rating?: number;
  note?: string;
  tags: string[];
  /** A genre such as "Fantasy", or a subgenre such as "Romantasy" (see genres.ts for which genre it belongs to). */
  genre?: string;
  /** Books only: listened to rather than read. */
  audiobook?: boolean;
  /** Films and series: animated (a format, not a genre). Left out until someone or something has checked. */
  animated?: boolean;
  pages?: number;
  words?: number;
  /** Movies: running time. Series and podcasts: minutes per episode. */
  minutes?: number;
  /** Series and podcasts: episodes watched or heard. */
  episodes?: number;
  /** Free-form notebook pages: text, photos, stickers and drawing. */
  notebook?: Page[];
  /** Cover image stored locally. Never a remote URL. */
  cover?: Blob;
  /** Where it was found, its ids and the details as found (see meta.ts). */
  meta?: ItemMeta;
  /** Links to other items: series, seasons, sequels, adaptations, spin-offs… */
  links?: ItemLink[];
  /** How it felt, from MOODS. */
  moods?: Mood[];
  /** Series and podcasts: seasons and which episodes you've seen. */
  seasons?: Season[];
  createdAt: number;
  updatedAt: number;
  /** Set when moved to Recently deleted; absent while active. */
  deletedAt?: number;
}

/** What the add/edit form provides. Everything else is filled in. */
export interface ItemInput {
  type: unknown;
  title: unknown;
  creator?: unknown;
  status?: unknown;
  dateFinished?: unknown;
  rating?: unknown;
  note?: unknown;
  tags?: unknown;
  genre?: unknown;
  audiobook?: unknown;
  animated?: unknown;
  pages?: unknown;
  words?: unknown;
  minutes?: unknown;
  episodes?: unknown;
  meta?: unknown;
  links?: unknown;
  moods?: unknown;
  seasons?: unknown;
}

export type FieldError = { field: keyof ItemInput; message: string };

/** What validation produces: everything the user controls in the form. */
export type ItemValue = Omit<Item, 'id' | 'createdAt' | 'updatedAt' | 'cover' | 'deletedAt' | 'notebook'>;

export type ValidationResult =
  | { ok: true; value: ItemValue; warnings: FieldError[] }
  | { ok: false; errors: FieldError[] };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date as YYYY-MM-DD in the user's local time zone. */
export function today(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Generates a UUID v4. Uses crypto.randomUUID() in secure contexts and
 * falls back to crypto.getRandomValues() so local Wi-Fi testing over HTTP works.
 */
export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Yesterday as YYYY-MM-DD in local time. */
export function yesterday(now = new Date()): string {
  const d = new Date(now);
  d.setDate(d.getDate() - 1);
  return today(d);
}

/** Splits "sci-fi, Rome ,  " into ["sci-fi", "Rome"]. Validation happens later. */
export function parseTags(text: string): string[] {
  return text.split(',').map((t) => t.trim()).filter((t) => t !== '');
}

export function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    y >= 1000 &&
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

function optionalText(
  raw: unknown,
  field: keyof ItemInput,
  max: number,
  tooLong: string,
  errors: FieldError[],
): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') {
    errors.push({ field, message: 'This field must be text.' });
    return undefined;
  }
  const value = raw.trim();
  if (value.length > max) errors.push({ field, message: tooLong });
  return value === '' ? undefined : value;
}

export function validateItem(input: ItemInput, now = new Date()): ValidationResult {
  const errors: FieldError[] = [];
  const warnings: FieldError[] = [];

  // Type
  const type = input.type;
  if (typeof type !== 'string' || !(ITEM_TYPES as readonly string[]).includes(type)) {
    errors.push({ field: 'type', message: 'Choose a type.' });
  }

  // Title (required)
  let title = '';
  if (typeof input.title !== 'string' || input.title.trim() === '') {
    errors.push({ field: 'title', message: 'Add a title.' });
  } else {
    title = input.title.trim();
    if (title.length > LIMITS.title) {
      errors.push({ field: 'title', message: `Keep the title under ${LIMITS.title} characters.` });
    }
  }

  const creator = optionalText(
    input.creator, 'creator', LIMITS.creator,
    `Keep this under ${LIMITS.creator} characters.`, errors,
  );
  const note = optionalText(
    input.note, 'note', LIMITS.note,
    `Keep the note under ${LIMITS.note} characters.`, errors,
  );

  // Status (defaults to finished)
  const status = input.status ?? 'finished';
  if (typeof status !== 'string' || !(ITEM_STATUSES as readonly string[]).includes(status)) {
    errors.push({ field: 'status', message: 'Choose a status.' });
  }

  // Date (defaults to today; a future date is allowed with a warning)
  const date = input.dateFinished ?? today(now);
  if (typeof date !== 'string' || !isValidDate(date)) {
    errors.push({ field: 'dateFinished', message: 'Pick a valid date.' });
  } else if (date > today(now)) {
    warnings.push({ field: 'dateFinished', message: 'This date is in the future.' });
  }

  // Rating (optional whole number 1–5)
  let rating: number | undefined;
  if (input.rating !== undefined && input.rating !== null && input.rating !== '') {
    if (typeof input.rating !== 'number' || !Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
      errors.push({ field: 'rating', message: 'Rating must be from 1 to 5.' });
    } else {
      rating = input.rating;
    }
  }

  // Tags (optional list of short strings; duplicates collapse, case-insensitive)
  const tags: string[] = [];
  if (input.tags !== undefined && input.tags !== null) {
    if (!Array.isArray(input.tags) || input.tags.some((t) => typeof t !== 'string')) {
      errors.push({ field: 'tags', message: 'Tags must be text.' });
    } else {
      const seen = new Set<string>();
      for (const raw of input.tags as string[]) {
        const tag = raw.trim();
        if (tag === '') continue;
        if (tag.length > LIMITS.tag) {
          errors.push({ field: 'tags', message: `Keep each tag under ${LIMITS.tag} characters.` });
          break;
        }
        const key = tag.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          tags.push(tag);
        }
      }
      if (tags.length > LIMITS.tags) {
        errors.push({ field: 'tags', message: `Use at most ${LIMITS.tags} tags.` });
      }
    }
  }

  // Genre (optional short text)
  const genre = optionalText(input.genre, 'genre', LIMITS.genre, `Keep the genre under ${LIMITS.genre} characters.`, errors);

  // Length: whole numbers, only for types where they make sense.
  const allowed = (ITEM_TYPES as readonly string[]).includes(type as string) ? LENGTH_FIELDS[type as ItemType] : [];
  const numbers: Partial<Record<keyof typeof NUMBER_LIMITS, number>> = {};
  for (const field of ['pages', 'words', 'minutes', 'episodes'] as const) {
    const raw = input[field];
    if (raw === undefined || raw === null || raw === '' || !allowed.includes(field)) continue;
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > NUMBER_LIMITS[field]) {
      errors.push({ field, message: 'Use a whole number.' });
    } else {
      numbers[field] = raw;
    }
  }
  let audiobook = false;
  if (input.audiobook !== undefined && input.audiobook !== null) {
    if (typeof input.audiobook !== 'boolean') errors.push({ field: 'audiobook', message: 'Choose yes or no.' });
    else audiobook = input.audiobook && allowed.includes('audiobook');
  }

  const canAnimate = (ANIMATED_TYPES as readonly string[]).includes(type as string);
  // Three states for films and series: animated, not animated, or not checked yet (left out).
  let animated: boolean | undefined;
  if (input.animated !== undefined && input.animated !== null) {
    if (typeof input.animated !== 'boolean') errors.push({ field: 'animated', message: 'Choose yes or no.' });
    else if (canAnimate) animated = input.animated;
  }
  // "Animation" used to be a genre: from older backups and devices it becomes the mark.
  let category = genre;
  if (category?.toLowerCase() === 'animation') {
    category = undefined;
    if (canAnimate) animated = true;
  }

  if (errors.length > 0) return { ok: false, errors };

  const value: ItemValue = {
    type: type as ItemType,
    title,
    status: status as ItemStatus,
    dateFinished: date as string,
    tags,
  };
  if (creator !== undefined) value.creator = creator;
  if (note !== undefined) value.note = note;
  if (rating !== undefined) value.rating = rating;
  if (category !== undefined) value.genre = category;
  if (audiobook) value.audiobook = true;
  if (animated !== undefined) value.animated = animated;
  Object.assign(value, numbers);
  // Search details and links are kept only in their checked form; anything odd is dropped.
  const meta = cleanMeta(input.meta);
  if (meta) value.meta = meta;
  const links = cleanLinks(input.links);
  if (links) value.links = links;
  // Moods: only known ones, at most five, no repeats.
  if (Array.isArray(input.moods)) {
    const moods = [...new Set(input.moods.filter((m): m is Mood => (MOODS as readonly unknown[]).includes(m)))].slice(0, MAX_MOODS);
    if (moods.length) value.moods = moods;
  }
  if ((EPISODIC as readonly string[]).includes(type as string)) {
    const seasons = cleanSeasons(input.seasons);
    if (seasons) {
      value.seasons = seasons;
      // Episodes seen follow the tracker, so watch time adds up.
      const { watched } = progressOf(seasons);
      if (watched) value.episodes = watched;
    }
  }
  return { ok: true, value, warnings };
}


/** Words read for a finished item: the word count, or pages × 250. */
export function wordsOf(item: Item): number {
  if (!LENGTH_FIELDS[item.type].includes('words')) return 0;
  return item.words ?? (item.pages ? item.pages * WORDS_PER_PAGE : 0);
}

/** Minutes watched for a movie or series. */
export function minutesWatched(item: Item): number {
  if (item.type === 'movie') return item.minutes ?? 0;
  if (item.type === 'series') return (item.minutes ?? 0) * (item.episodes ?? 0);
  return 0;
}

/** Manga (and manhwa, manhua): books marked so by their category or a tag. They stand as small volumes. */
/** What filters offer: every type, with manga (books tagged manga) and anime (films and series tagged anime) as kinds of their own. */
export type Kind = ItemType | 'manga' | 'anime';
export const KINDS: readonly Kind[] = ITEM_TYPES.flatMap((t): Kind[] => (t === 'book' ? ['book', 'manga'] : t === 'series' ? ['series', 'anime'] : [t]));
export const kindOf = (i: { type: ItemType; genre?: string; tags?: readonly string[] }): Kind => (isManga(i) ? 'manga' : isAnime(i) ? 'anime' : i.type);
export const KIND_LABELS: Record<Kind, string> = { ...TYPE_LABELS, manga: 'Manga', anime: 'Anime' };
export const KIND_ICONS: Record<Kind, string> = { ...TYPE_ICONS, manga: '🍥', anime: '🌸' };
export const kindColor = (k: Kind) => `var(--type-${k === 'manga' ? 'book' : k === 'anime' ? 'series' : k})`;

/** A film or series tagged anime (or with Anime as its category). */
export const isAnime = (i: { type: string; genre?: string; tags?: readonly string[] }) =>
  (i.type === 'movie' || i.type === 'series') && [i.genre ?? '', ...(i.tags ?? [])].some((t) => /\banime\b/i.test(t));

export const isManga = (i: { type: string; genre?: string; tags?: readonly string[] }) =>
  i.type === 'book' && [i.genre ?? '', ...(i.tags ?? [])].some((t) => /\bman(ga|hwa|hua)\b/i.test(t));

/** A fic renamed at its source keeps your title and adds the new one: "Old (now updated: New)". */
export const isRenameOf = (next: string, old: string) => next.startsWith(`${old} (now updated: `) && next.endsWith(')');
