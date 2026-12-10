/**
 * Keeps an unsaved add-form draft on this device, so closing the form by
 * accident never loses what was typed. Storage can be unavailable (private
 * windows, blocked site data), so every access is wrapped and failure is silent.
 */

import { parseTags, type FieldError, type Item, type ItemInput } from './model';

const KEY = 'consumed:add-draft';

export interface Draft {
  type: string;
  title: string;
  creator: string;
  status: string;
  dateFinished: string;
  rating: number | null;
  note: string;
  tags: string;
  genre: string;
  audiobook: boolean;
  animated: boolean;
  /** Number fields are kept as typed text until saved. */
  pages: string;
  words: string;
  minutes: string;
  episodes: string;
  /** Picked moods (see MOODS). */
  moods: string[];
}

const NUMBER_FIELDS = ['pages', 'words', 'minutes', 'episodes'] as const;

export function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return null;
    const d = data as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    const rating = typeof d.rating === 'number' && Number.isInteger(d.rating) && d.rating >= 1 && d.rating <= 5 ? d.rating : null;
    return {
      type: str(d.type),
      title: str(d.title),
      creator: str(d.creator),
      status: str(d.status),
      dateFinished: str(d.dateFinished),
      rating,
      note: str(d.note),
      tags: str(d.tags),
      genre: str(d.genre),
      audiobook: d.audiobook === true,
      animated: d.animated === true,
      pages: str(d.pages),
      words: str(d.words),
      minutes: str(d.minutes),
      episodes: str(d.episodes),
      moods: Array.isArray(d.moods) ? d.moods.filter((m): m is string => typeof m === 'string').slice(0, 5) : [],
    };
  } catch {
    return null;
  }
}

export function saveDraft(draft: Draft): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    /* storage unavailable: the draft just won't survive a reload */
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** A draft is worth restoring only if something was actually typed. */
export function hasContent(d: Draft): boolean {
  return [d.title, d.creator, d.note, d.tags, d.genre, d.pages, d.words, d.minutes, d.episodes].some((v) => v.trim() !== '') || d.rating !== null || (d.moods?.length ?? 0) > 0;
}

/** Form state -> what validation and storage expect. Shared by add and edit. */
export function draftToInput(d: Draft): ItemInput {
  return {
    type: d.type,
    title: d.title,
    creator: d.creator,
    status: d.status,
    dateFinished: d.dateFinished,
    rating: d.rating ?? undefined,
    note: d.note,
    tags: parseTags(d.tags),
    genre: d.genre,
    audiobook: d.audiobook,
    animated: d.animated,
    moods: d.moods ?? [],
    ...Object.fromEntries(NUMBER_FIELDS.map((f) => [f, toNumber(d[f])])),
  };
}

/** "1 200" or "1,200" → 1200. Anything else is passed on so validation can explain. */
function toNumber(text: string): number | string | undefined {
  const t = text.trim().replace(/[\s,._']/g, '');
  if (t === '') return undefined;
  return /^\d{1,9}$/.test(t) ? Number(t) : text;
}

/** A saved item -> form state, for editing. */
export function draftFromItem(item: Item): Draft {
  return {
    type: item.type,
    title: item.title,
    creator: item.creator ?? '',
    status: item.status,
    dateFinished: item.dateFinished,
    rating: item.rating ?? null,
    note: item.note ?? '',
    tags: item.tags.join(', '),
    genre: item.genre ?? '',
    audiobook: item.audiobook === true,
    animated: item.animated === true,
    pages: item.pages ? String(item.pages) : '',
    words: item.words ? String(item.words) : '',
    minutes: item.minutes ? String(item.minutes) : '',
    episodes: item.episodes ? String(item.episodes) : '',
    moods: [...(item.moods ?? [])],
  };
}

/** What the Add and Edit forms ask for on top of the item's own checks. Imports and sync don't. */
export function formErrors(d: Pick<Draft, 'genre'>): FieldError[] {
  return d.genre.trim() ? [] : [{ field: 'genre', message: 'Pick a genre, or add your own.' }];
}
