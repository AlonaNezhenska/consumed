/**
 * The consumed data model. See docs/DATA_MODEL.md.
 *
 * Validation is allowlist-based: anything outside the expected shape is
 * rejected, never "cleaned up". Error messages are fixed strings and never
 * echo the input back.
 */

export const SCHEMA_VERSION = 1;

export const ITEM_TYPES = [
  'book',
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
  book: '📖', movie: '🎬', series: '📺', podcast: '🎧', article: '📰',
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
} as const;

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
}

export type FieldError = { field: keyof ItemInput; message: string };

export type ValidationResult =
  | { ok: true; value: Omit<Item, 'id' | 'createdAt' | 'updatedAt' | 'cover' | 'deletedAt'>; warnings: FieldError[] }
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

  if (errors.length > 0) return { ok: false, errors };

  const value: Omit<Item, 'id' | 'createdAt' | 'updatedAt' | 'cover' | 'deletedAt'> = {
    type: type as ItemType,
    title,
    status: status as ItemStatus,
    dateFinished: date as string,
    tags,
  };
  if (creator !== undefined) value.creator = creator;
  if (note !== undefined) value.note = note;
  if (rating !== undefined) value.rating = rating;
  return { ok: true, value, warnings };
}
