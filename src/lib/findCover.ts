/**
 * Finding a cover (and the author or creator) for something added without
 * search: a related title, or anything saved before a source was set up.
 * Uses the same lookup as Add, so it's only asked when lookup is on.
 */
import { fillBlanks, setCover } from './db';
import { GENRES, guessGenre, isAnimated } from './genres';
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
  /** One of the app's categories (GENRES), when the source's genres say which. */
  genre?: string;
  animated?: boolean;
  /** Films: running time. Series: the usual episode length. */
  minutes?: number;
  /** Series: how many episodes it has. */
  episodes?: number;
  /** A database matched it and listed its genres, so animated (or not) is known. */
  animatedKnown?: boolean;
}

const year = (d?: string) => d?.slice(0, 4);
const categoryOf = (r: Pick<MediaResult, 'genre' | 'genres'>) => {
  const g = r.genre ?? guessGenre(r.genres ?? []);
  return g && (GENRES as readonly string[]).includes(g) ? g : undefined;
};

/**
 * Cover, creator and category: from the source it came from first, then a
 * search by title. Stops as soon as it has what it was asked for. Never throws.
 */
export async function findCover(q: CoverQuery, need: { cover?: boolean; genre?: boolean; minutes?: boolean; episodes?: boolean; animated?: boolean } = { cover: true, genre: true }): Promise<Found> {
  const out: Found = { cover: null };
  const done = () => (!need.cover || !!out.cover) && (!need.genre || !!out.genre) && (!need.minutes || !!out.minutes) && (!need.episodes || !!out.episodes) && (!need.animated || !!out.animatedKnown);
  const take = async (r: MediaResult | null | undefined) => {
    if (!r) return;
    if (!out.creator && r.creator) out.creator = r.creator;
    if (r.animated || isAnimated(r.genres ?? [])) out.animated = true;
    if (r.category === q.category && (r.genres?.length || r.animated)) out.animatedKnown = true;
    if (need.minutes && !out.minutes && r.minutes && r.category === q.category) out.minutes = r.minutes;
    if (need.episodes && !out.episodes && r.episodes && r.category === q.category) out.episodes = r.episodes;
    if (need.genre && !out.genre) {
      const g = categoryOf(r);
      if (g) out.genre = g;
    }
    if (need.cover && !out.cover && (r.coverUrl || r.coverData)) out.cover = await coverFor(r).catch(() => null);
  };
  try {
    if (need.cover && q.coverUrl) out.cover = await coverFor({ coverUrl: q.coverUrl }).catch(() => null);
    if (done()) return out;
    if (q.provider && q.providerId && q.provider !== 'url') {
      await take(
        await getDetails({
          key: `${q.provider}:${q.providerId}`, provider: q.provider, providerId: q.providerId, category: q.category, title: q.title,
          ...(q.released ? { released: q.released } : {}),
        } as MediaResult).catch(() => null),
      );
      if (done()) return out;
    }
    const answer = await searchAll(q.title, q.category);
    const want = normTitle(q.title);
    const same = answer.results.filter((r) => r.category === q.category && normTitle(r.title) === want);
    // Prefer the one from the same year, or by the same author, when there are several.
    const ranked = [
      ...same.filter((r) => q.released && year(r.released) === year(q.released)),
      ...same.filter((r) => q.creator && r.creator && normTitle(r.creator) === normTitle(q.creator)),
      ...same,
    ];
    for (const r of [...new Set(ranked)].slice(0, 8)) {
      await take(r);
      if (done()) break;
    }
  } catch {
    /* nothing more this time */
  }
  return out;
}

export const queryFor = (i: Item): CoverQuery => ({
  title: i.meta?.original?.title ?? i.title,
  category: i.type,
  provider: i.meta?.source?.provider,
  providerId: i.meta?.source?.id,
  released: i.meta?.released,
  creator: i.creator,
});

/**
 * "Literary fiction" guessed only from a source saying "Fiction": an old
 * guess, worth looking at again. One you picked yourself has no such trail.
 */
export const vagueGenre = (i: Item) =>
  i.genre === 'Literary fiction' && !!i.meta?.genres?.length && i.meta.genres.every((g) => /^\s*(fiction|novel|general)\s*$/i.test(g));

const needsGenre = (i: Item) => !i.genre || vagueGenre(i);
/** Films and series nobody has marked animated or not yet. */
export const needsAnimated = (i: Item) => (i.type === 'movie' || i.type === 'series') && i.animated === undefined;
/** Films without a running time, series without an episode length. */
export const needsMinutes = (i: Item) => (i.type === 'movie' || i.type === 'series') && !i.minutes;
/**
 * Finished series without an episode count. "Episodes" means episodes watched,
 * so only finished ones get the full count; the episode tracker sets it otherwise.
 */
/** Series without the number of episodes (unless you track seasons episode by episode), whatever their status. */
export const needsEpisodes = (i: Item) => i.type === 'series' && !i.episodes && !i.seasons?.length;

/** Things without a cover or a category, newest first. */
export const missingDetails = (items: readonly Item[]) =>
  items.filter((i) => (!i.cover || needsGenre(i) || needsMinutes(i) || needsEpisodes(i) || needsAnimated(i)) && i.deletedAt === undefined).sort((a, b) => b.createdAt - a.createdAt);

/** Looks things up one at a time (gently on the sources) and fills only what's empty. */
/** Closest kin first: a season's show, a sequel's first part, the same world; then anything linked. */
const KIN_ORDER = ['part_of', 'has_part', 'sequel', 'prequel', 'spinoff', 'same_universe', 'adaptation_of', 'adapted_as'];

/** The genre of something this item is linked to, for when no source knows its own. */
export function genreFromLinks(i: Item, library: readonly Item[]): string | undefined {
  const byId = new Map(library.map((x) => [x.id, x]));
  const links = [...(i.links ?? [])].sort((a, b) => {
    const ra = KIN_ORDER.indexOf(a.kind);
    const rb = KIN_ORDER.indexOf(b.kind);
    return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
  });
  for (const l of links) {
    const other = byId.get(l.to);
    if (other?.genre && !other.deletedAt) return other.genre;
  }
  return undefined;
}

export async function fillDetails(
  items: readonly Item[],
  onProgress: (done: number, covers: number, genres: number) => void,
  signal?: AbortSignal,
  library: readonly Item[] = items,
): Promise<{ covers: number; genres: number; lengths: number }> {
  let covers = 0;
  let genres = 0;
  let lengths = 0;
  let done = 0;
  for (const i of items) {
    if (signal?.aborted) break;
    const r = await findCover(queryFor(i), { cover: !i.cover, genre: needsGenre(i), minutes: needsMinutes(i), episodes: needsEpisodes(i), animated: needsAnimated(i) });
    if (r.cover && !i.cover) {
      try {
        await setCover(i.id, r.cover);
        covers++;
      } catch {
        /* not an image we can keep */
      }
    }
    // Nothing found anywhere: take the genre of what it's linked to (a season gets its show's).
    if (!r.genre && !i.genre) {
      const kin = genreFromLinks(i, library);
      if (kin) r.genre = kin;
    }
    const newGenre = r.genre && needsGenre(i) && r.genre !== i.genre;
    const newMinutes = r.minutes && needsMinutes(i) ? r.minutes : undefined;
    const newEpisodes = r.episodes && needsEpisodes(i) ? r.episodes : undefined;
    const newAnimated = needsAnimated(i) && (r.animated || r.animatedKnown) ? !!r.animated : undefined;
    if (newGenre || (r.creator && !i.creator) || newAnimated !== undefined || newMinutes || newEpisodes) {
      await fillBlanks(i.id, { ...(newGenre ? { genre: r.genre } : {}), ...(r.creator ? { creator: r.creator } : {}), ...(newAnimated !== undefined ? { animated: newAnimated } : {}), ...(newMinutes ? { minutes: newMinutes } : {}), ...(newEpisodes ? { episodes: newEpisodes } : {}) }, vagueGenre(i));
      if (newGenre) genres++;
      if (newMinutes || newEpisodes) lengths++;
    }
    onProgress(++done, covers, genres);
  }
  return { covers, genres, lengths };
}
