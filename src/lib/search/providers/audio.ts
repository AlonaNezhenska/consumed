/**
 * Apple's iTunes Search API (no key): podcasts, audiobooks, albums, and films
 * and TV shows with their artwork. Listen Notes (key, server only): podcasts.
 */
import { guessGenre } from '../../genres';
import type { ItemType } from '../../model';
import { arr, count, date, getJSON, httpsUrl, longText, obj, result, strings, text } from '../clean';
import type { Context, MediaResult, Provider, Query } from '../types';

type Kind = 'movie' | 'series' | 'podcast' | 'audiobook' | 'album';
const PARAMS: Record<Kind, { media: string; entity: string }> = {
  movie: { media: 'movie', entity: 'movie' },
  series: { media: 'tvShow', entity: 'tvSeason' },
  podcast: { media: 'podcast', entity: 'podcast' },
  audiobook: { media: 'audiobook', entity: 'audiobook' },
  album: { media: 'music', entity: 'album' },
};

/** Bigger artwork than the 100 px thumbnail. */
const art = (r: Record<string, unknown>) => {
  const u = httpsUrl(r.artworkUrl600 ?? r.artworkUrl100);
  return u && /^https:\/\/[\w-]+\.mzstatic\.com\//.test(u) ? u.replace(/\/\d+x\d+(bb)?\.(jpg|png)$/, '/400x400bb.jpg') : undefined;
};

export function parseItunes(kind: Kind, data: unknown): MediaResult[] {
  const out: MediaResult[] = [];
  const shows = new Set<string>();
  for (const x of arr(obj(data).results).slice(0, 25)) {
    const r = obj(x);
    const genres = strings([r.primaryGenreName, ...arr(r.genres)], 5);
    const common = {
      released: date(r.releaseDate),
      genres: genres.filter((g) => g !== 'Podcasts'),
      genre: guessGenre(genres),
      coverUrl: art(r),
    };
    if (kind === 'series') {
      // One entry per show, not one per season.
      const show = text(r.artistName);
      const id = count(r.artistId, 1e12);
      if (!show || !id || shows.has(String(id))) continue;
      shows.add(String(id));
      // The store dates a show by the season on sale, not when it began, so no date.
      out.push(result('itunes', `show/${id}`, {
        ...common, released: undefined, category: 'series', title: show, description: longText(r.longDescription), identifiers: { itunes: `show/${id}` },
      }));
      continue;
    }
    const id = count(kind === 'movie' ? r.trackId : r.collectionId, 1e12);
    const title = text(kind === 'movie' ? r.trackName : r.collectionName);
    if (!id || !title) continue;
    const category: ItemType = kind === 'audiobook' ? 'book' : kind;
    out.push(result('itunes', `${kind}/${id}`, {
      ...common,
      category,
      subcategory: kind === 'audiobook' ? 'Audiobook' : undefined,
      audiobook: kind === 'audiobook' || undefined,
      title,
      creator: text(r.artistName),
      description: longText(r.longDescription ?? r.description),
      minutes: kind === 'movie' ? count(Math.round(Number(r.trackTimeMillis) / 60000), 100_000) : undefined,
      episodes: kind === 'podcast' ? count(r.trackCount, 100_000) : undefined,
      url: httpsUrl(r.collectionViewUrl ?? r.trackViewUrl),
      identifiers: { itunes: `${kind}/${id}` },
    }));
    if (out.length >= 8) break;
  }
  return out.slice(0, 8);
}

/** Which iTunes searches a query needs. */
export function itunesKinds(q: Query, screen: boolean): Kind[] {
  if (q.category === 'movie') return ['movie'];
  if (q.category === 'series') return ['series'];
  if (q.category === 'podcast') return ['podcast'];
  if (q.category === 'album') return ['album'];
  if (q.category === 'book') return ['audiobook'];
  if (q.category) return [];
  // Everything: podcasts always; films and shows only when there's no other source of posters.
  return screen ? ['podcast', 'movie', 'series'] : ['podcast'];
}

export async function itunesSearch(kind: Kind, q: string, ctx: Context): Promise<MediaResult[]> {
  const params = new URLSearchParams({ term: q, ...PARAMS[kind], limit: kind === 'series' ? '25' : '10' });
  return parseItunes(kind, await getJSON(`https://itunes.apple.com/search?${params}`, ctx));
}

export const itunes: Provider = {
  id: 'itunes',
  name: 'Apple iTunes',
  attribution: 'Artwork and details from the Apple iTunes Search API',
  categories: ['podcast', 'book', 'album', 'movie', 'series'],
  browser: true,
  async search(q, ctx) {
    const kinds = itunesKinds(q, !ctx.env.TMDB_API_KEY);
    const all = await Promise.allSettled(kinds.map((k) => itunesSearch(k, q.text, ctx)));
    if (all.length && all.every((r) => r.status === 'rejected')) throw (all[0] as PromiseRejectedResult).reason;
    return all.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  },
};

export function parseListenNotes(data: unknown): MediaResult[] {
  const out: MediaResult[] = [];
  for (const x of arr(obj(data).results).slice(0, 10)) {
    const r = obj(x);
    const id = typeof r.id === 'string' && /^[a-f0-9]{32}$/.test(r.id) ? r.id : undefined;
    const title = text(r.title_original);
    if (!id || !title) continue;
    const img = httpsUrl(r.image ?? r.thumbnail);
    out.push(result('listennotes', id, {
      category: 'podcast',
      title,
      creator: text(r.publisher_original),
      description: longText(r.description_original),
      released: typeof r.earliest_pub_date_ms === 'number' ? date(Math.round(r.earliest_pub_date_ms / 1000)) : undefined,
      coverUrl: img && /^https:\/\/([\w-]+\.)*listennotes\.com\//.test(img) ? img : undefined,
      episodes: count(r.total_episodes, 100_000),
      url: httpsUrl(r.listennotes_url),
      identifiers: { listennotes: id },
    }));
  }
  return out;
}

export const listenNotes: Provider = {
  id: 'listennotes',
  name: 'Listen Notes',
  attribution: 'Podcast data from Listen Notes',
  categories: ['podcast'],
  needs: ['LISTEN_NOTES_API_KEY'],
  browser: false,
  async search(q, ctx) {
    const params = new URLSearchParams({ q: q.text, type: 'podcast', only_in: 'title', page_size: '8' });
    return parseListenNotes(await getJSON(`https://listen-api.listennotes.com/api/v2/search?${params}`, ctx, {
      headers: { 'X-ListenAPI-Key': ctx.env.LISTEN_NOTES_API_KEY ?? '' },
    }));
  },
};
