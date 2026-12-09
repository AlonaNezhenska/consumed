/**
 * Finding a cover (and the author or creator) for something added without
 * search: a related title, or anything saved before a source was set up.
 * Uses the same lookup as Add, so it's only asked when lookup is on.
 */
import { setCover } from './db';
import { normTitle } from './meta';
import type { Item, ItemType } from './model';
import { coverFor, getDetails, searchAll } from './search/client';
import type { MediaResult, ProviderId } from './search/types';

export interface CoverQuery {
  title: string;
  category: ItemType;
  provider?: ProviderId | undefined;
  providerId?: string | undefined;
  coverUrl?: string | undefined;
  released?: string | undefined;
  creator?: string | undefined;
}

export interface Found {
  cover: Blob | null;
  creator?: string;
}

const year = (d?: string) => d?.slice(0, 4);

/** Tries the source it came from first, then a search by title. Never throws. */
export async function findCover(q: CoverQuery): Promise<Found> {
  let creator: string | undefined;
  try {
    if (q.coverUrl) {
      const b = await coverFor({ coverUrl: q.coverUrl });
      if (b) return { cover: b };
    }
    if (q.provider && q.providerId && q.provider !== 'url') {
      const full = await getDetails({
        key: `${q.provider}:${q.providerId}`, provider: q.provider, providerId: q.providerId, category: q.category, title: q.title,
        ...(q.released ? { released: q.released } : {}),
      } as MediaResult).catch(() => null);
      creator = full?.creator;
      if (full && (full.coverUrl || full.coverData)) {
        const b = await coverFor(full).catch(() => null);
        if (b) return { cover: b, ...(creator ? { creator } : {}) };
      }
    }
    const answer = await searchAll(q.title, q.category);
    const want = normTitle(q.title);
    const same = answer.results.filter((r) => r.category === q.category && normTitle(r.title) === want && (r.coverUrl || r.coverData));
    // Prefer the one from the same year, or by the same author, when there are several.
    const best =
      same.find((r) => q.released && year(r.released) === year(q.released)) ??
      same.find((r) => q.creator && r.creator && normTitle(r.creator) === normTitle(q.creator)) ??
      same[0];
    if (best) {
      const b = await coverFor(best).catch(() => null);
      const by = creator ?? best.creator;
      return { cover: b, ...(by ? { creator: by } : {}) };
    }
  } catch {
    /* no cover this time */
  }
  return { cover: null, ...(creator ? { creator } : {}) };
}

export const queryFor = (i: Item): CoverQuery => ({
  title: i.meta?.original?.title ?? i.title,
  category: i.type,
  provider: i.meta?.source?.provider,
  providerId: i.meta?.source?.id,
  released: i.meta?.released,
  creator: i.creator,
});

/** Things without a cover, newest first. */
export const missingCovers = (items: readonly Item[]) =>
  items.filter((i) => !i.cover && i.deletedAt === undefined).sort((a, b) => b.createdAt - a.createdAt);

/** Looks for covers one at a time (gently on the sources); returns how many were found. */
export async function fillCovers(items: readonly Item[], onProgress: (done: number, found: number) => void, signal?: AbortSignal): Promise<number> {
  let found = 0;
  let done = 0;
  for (const i of items) {
    if (signal?.aborted) break;
    const r = await findCover(queryFor(i));
    if (r.cover) {
      try {
        await setCover(i.id, r.cover);
        found++;
      } catch {
        /* not an image we can keep */
      }
    }
    onProgress(++done, found);
  }
  return found;
}
