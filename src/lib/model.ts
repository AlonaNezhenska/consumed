/**
 * The consumed data model. See docs/DATA_MODEL.md.
 *
 * Validation is allowlist-based: anything outside the expected shape is
 * rejected, never "cleaned up". Error messages are fixed strings and never
 * echo the input back.
 */

export const SCHEMA_VERSION = 2;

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

export const ITEM_STATUSES = ['finished', 'in_progress', 'abandoned', 'want'] as const;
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
};

export const LIMITS = {
  title: 200,
  creator: 200,
  note: 5000,
  tag: 40,
  tags: 20,
  genre: 40,
  journalText: 2000,
  journalPlace: 30,
  journal: 500,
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

export type JournalKind = 'note' | 'quote';

/** A note or quote written while reading or watching. */
export interface JournalEntry {
  id: string;
  /** When it was written (ms since 1970). */
  at: number;
  kind: JournalKind;
  text: string;
  /** Page, chapter or timestamp, as the user typed it. */
  place?: string;
}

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
  /** One category, such as "Fantasy". Set by hand, from lookup or by AI. */
  genre?: string;
  /** Books only: listened to rather than read. */
  audiobook?: boolean;
  pages?: number;
  words?: number;
  /** Movies: running time. Series and podcasts: minutes per episode. */
  minutes?: number;
  /** Series and podcasts: episodes watched or heard. */
  episodes?: number;
  /** Notes and quotes along the way, oldest first. */
  journal?: JournalEntry[];
  /** Cover image stored locally. Never a remote URL. */
  cover?: Blob;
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
  pages?: unknown;
  words?: unknown;
  minutes?: unknown;
  episodes?: unknown;
}

export type FieldError = { field: keyof ItemInput; message: string };

/** What validation produces: everything the user controls in the form. */
export type ItemValue = Omit<Item, 'id' | 'createdAt' | 'updatedAt' | 'cover' | 'deletedAt' | 'journal'>;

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
  const genre = optionalText(input.genre, 'genre', LIMITS.genre, `Keep the category under ${LIMITS.genre} characters.`, errors);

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
  if (genre !== undefined) value.genre = genre;
  if (audiobook) value.audiobook = true;
  Object.assign(value, numbers);
  return { ok: true, value, warnings };
}

/**
 * Checks a stored or imported journal. Returns null if anything is wrong,
 * so a bad import item is skipped rather than half-saved.
 */
export function validateJournal(raw: unknown, now = Date.now()): JournalEntry[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > LIMITS.journal) return null;
  const out: JournalEntry[] = [];
  for (const e of raw) {
    if (typeof e !== 'object' || e === null || Array.isArray(e)) return null;
    const r = e as Record<string, unknown>;
    if (Object.keys(r).some((k) => !['id', 'at', 'kind', 'text', 'place'].includes(k))) return null;
    if (typeof r.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(r.id)) return null;
    if (typeof r.at !== 'number' || !Number.isFinite(r.at) || r.at < 0 || r.at > now + 86_400_000) return null;
    if (r.kind !== 'note' && r.kind !== 'quote') return null;
    if (typeof r.text !== 'string' || !r.text.trim() || r.text.length > LIMITS.journalText) return null;
    if (r.place !== undefined && (typeof r.place !== 'string' || r.place.length > LIMITS.journalPlace)) return null;
    out.push({ id: r.id.toLowerCase(), at: r.at, kind: r.kind, text: r.text.trim(), ...(typeof r.place === 'string' && r.place.trim() ? { place: r.place.trim() } : {}) });
  }
  return out;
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
