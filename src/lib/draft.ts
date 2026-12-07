/**
 * Keeps an unsaved add-form draft on this device, so closing the form by
 * accident never loses what was typed. Storage can be unavailable (private
 * windows, blocked site data), so every access is wrapped and failure is silent.
 */

import { parseTags, type Item, type ItemInput } from './model';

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
}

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
  return [d.title, d.creator, d.note, d.tags].some((v) => v.trim() !== '') || d.rating !== null;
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
  };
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
  };
}
