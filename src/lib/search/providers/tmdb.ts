/**
 * Films and series: TMDB. Needs TMDB_API_KEY (a v3 key or a v4 read token), so it only runs on the server.
 * "This product uses the TMDB API but is not endorsed or certified by TMDB."
 */
import { guessGenre, isAnimated } from '../../genres';
import { arr, count, date, getJSON, longText, obj, result, strings, text } from '../clean';
import type { Context, MediaResult, Provider, RelationHint } from '../types';

const GENRES: Record<number, string> = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama',
  10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance',
  878: 'Science Fiction', 10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western', 10759: 'Action & Adventure',
  10762: 'Kids', 10763: 'News', 10764: 'Reality', 10765: 'Sci-Fi & Fantasy', 10766: 'Soap', 10767: 'Talk', 10768: 'War & Politics',
};

const IMG = 'https://image.tmdb.org/t/p/w342';
const poster = (p: unknown) => (typeof p === 'string' && /^\/[\w-]{5,60}\.(jpg|png)$/.test(p) ? `${IMG}${p}` : undefined);
const ID = /^(movie|tv)\/\d{1,10}$/;
const SEASON_ID = /^tv\/(\d{1,10})\/season\/(\d{1,3})$/;

/** The usual episode length: the middle of the episodes' running times. */
export function typicalRuntime(runtimes: unknown[]): number | undefined {
  const ok = runtimes.filter((n): n is number => typeof n === 'number' && n > 0 && n <= 1000).sort((a, b) => a - b);
  return ok.length ? Math.round(ok[Math.floor(ok.length / 2)]!) : undefined;
}

function call(path: string, params: Record<string, string>, ctx: Context) {
  const key = ctx.env.TMDB_API_KEY ?? '';
  const bearer = key.startsWith('eyJ');
  const qs = new URLSearchParams({ ...params, ...(bearer ? {} : { api_key: key }) });
  return getJSON(`https://api.themoviedb.org/3${path}?${qs}`, ctx, bearer ? { headers: { Authorization: `Bearer ${key}` } } : {});
}

function base(r: Record<string, unknown>, kind: 'movie' | 'tv'): MediaResult | null {
  const id = count(r.id, 1e10);
  const title = text(kind === 'movie' ? r.title : r.name);
  if (!id || !title) return null;
  const original = text(kind === 'movie' ? r.original_title : r.original_name);
  const genreNames = [
    ...arr(r.genre_ids).map((g) => GENRES[g as number]),
    ...arr(r.genres).map((g) => text(obj(g).name)),
  ].filter((g): g is string => !!g);
  const animated = genreNames.includes('Animation');
  return result('tmdb', `${kind}/${id}`, {
    category: kind === 'movie' ? 'movie' : 'series',
    subcategory: animated ? (kind === 'movie' ? 'Animated film' : 'Animated series') : undefined,
    title,
    altTitles: original && original !== title ? [original] : undefined,
    description: longText(r.overview),
    released: date(kind === 'movie' ? r.release_date : r.first_air_date),
    genres: [...new Set(genreNames)],
    genre: guessGenre(genreNames),
    ...(isAnimated(genreNames) ? { animated: true } : {}),
    coverUrl: poster(r.poster_path),
    url: `https://www.themoviedb.org/${kind}/${id}`,
    identifiers: { tmdb: `${kind}/${id}` },
  });
}

export function parseTmdbSearch(data: unknown): MediaResult[] {
  const out: MediaResult[] = [];
  for (const x of arr(obj(data).results).slice(0, 12)) {
    const r = obj(x);
    if (r.media_type !== 'movie' && r.media_type !== 'tv') continue;
    const m = base(r, r.media_type);
    if (m) out.push(m);
  }
  return out;
}

/** One season as its own entry: the show's genres and look, the season's own episodes and poster. */
/** Episodes aired so far: whole seasons before the latest aired episode, plus that season up to it. */
export function airedEpisodes(r: Record<string, unknown>): number | undefined {
  const last = obj(r.last_episode_to_air);
  const L = last.season_number, E = last.episode_number;
  if (typeof L !== 'number' || typeof E !== 'number' || L < 1 || E < 1) return undefined;
  let total = E;
  for (const s of arr(r.seasons).map(obj)) {
    const n = s.season_number, c = s.episode_count;
    if (typeof n === 'number' && n > 0 && n < L && typeof c === 'number' && c > 0) total += c;
  }
  const all = count(r.number_of_episodes, 10_000);
  return all ? Math.min(total, all) : Math.min(total, 10_000);
}

export function parseTmdbSeason(showData: unknown, seasonData: unknown, n: number): MediaResult | null {
  const show = parseTmdbDetails('tv', showData);
  const s = obj(seasonData);
  if (!show) return null;
  const name = text(s.name) ?? `Season ${n}`;
  const episodes = arr(s.episodes).map(obj);
  const m: MediaResult = {
    ...show,
    key: `tmdb:${show.providerId}/season/${n}`,
    providerId: `${show.providerId}/season/${n}`,
    title: `${show.title}: ${name}`,
    released: date(s.air_date) ?? show.released,
    coverUrl: poster(s.poster_path) ?? show.coverUrl,
    url: `${show.url}/season/${n}`,
  };
  delete m.relations;
  delete m.altTitles;
  const desc = longText(s.overview);
  if (desc) m.description = desc;
  // Episodes still to air don't count yet.
  const today = new Date().toISOString().slice(0, 10);
  const aired = episodes.filter((e) => typeof e.air_date !== 'string' || !e.air_date || e.air_date <= today);
  if (aired.length) m.episodes = Math.min(aired.length, 2000);
  else delete m.episodes;
  const minutes = typicalRuntime(episodes.map((e) => e.runtime)) ?? show.minutes;
  if (minutes) m.minutes = minutes;
  else delete m.minutes;
  return m;
}

export function parseTmdbDetails(kind: 'movie' | 'tv', data: unknown, collection?: unknown): MediaResult | null {
  const r = obj(data);
  const m = base(r, kind);
  if (!m) return null;
  const ext = obj(r.external_ids);
  if (typeof r.imdb_id === 'string' && /^tt\d{5,10}$/.test(r.imdb_id)) m.identifiers!.imdb = r.imdb_id;
  else if (typeof ext.imdb_id === 'string' && /^tt\d{5,10}$/.test(ext.imdb_id)) m.identifiers!.imdb = ext.imdb_id;
  if (typeof ext.wikidata_id === 'string' && /^Q\d{1,12}$/.test(ext.wikidata_id)) m.identifiers!.wikidata = ext.wikidata_id;
  const relations: RelationHint[] = [];
  if (kind === 'movie') {
    const crew = arr(obj(r.credits).crew).map(obj);
    const directors = strings(crew.filter((c) => c.job === 'Director').map((c) => c.name), 2);
    if (directors.length) m.creator = directors.join(', ');
    const minutes = count(r.runtime, 100_000);
    if (minutes) m.minutes = minutes;
    // Other films in the same collection: earlier ones come before, later ones after.
    const mine = m.released ?? '';
    for (const p of arr(obj(collection).parts).map(obj)) {
      const part = base(p, 'movie');
      if (!part || part.providerId === m.providerId) continue;
      relations.push({
        kind: part.released && mine && part.released < mine ? 'prequel' : 'sequel',
        title: part.title, category: 'movie', provider: 'tmdb', providerId: part.providerId,
        ...(part.released ? { released: part.released } : {}), ...(part.coverUrl ? { coverUrl: part.coverUrl } : {}),
      });
    }
  } else {
    const creators = strings(arr(r.created_by).map((c) => obj(c).name), 2);
    if (creators.length) m.creator = creators.join(', ');
    // Only what has aired: TMDB's total includes announced seasons that haven't started.
    const episodes = airedEpisodes(r) ?? count(r.number_of_episodes, 10_000);
    if (episodes) m.episodes = episodes;
    // TMDB often leaves episode_run_time empty now; the latest episode's runtime is the next best.
    const minutes = count(arr(r.episode_run_time)[0], 1000) ?? typicalRuntime([obj(r.last_episode_to_air).runtime, obj(r.next_episode_to_air).runtime]);
    if (minutes) m.minutes = minutes;
    // Seasons are their own entries, so each can have its own rating and progress.
    for (const s of arr(r.seasons).map(obj).slice(0, 20)) {
      const n = typeof s.season_number === 'number' ? s.season_number : -1;
      const name = text(s.name);
      if (n < 1 || !name) continue;
      relations.push({
        kind: 'has_part', title: `${m.title}: ${name}`, category: 'series', provider: 'tmdb',
        providerId: `${m.providerId}/season/${n}`,
        ...(typeof s.episode_count === 'number' && s.episode_count > 0 ? { episodes: Math.min(Math.round(s.episode_count), 2000) } : {}),
        ...(date(s.air_date) ? { released: date(s.air_date) } : {}), ...(poster(s.poster_path) ? { coverUrl: poster(s.poster_path) } : {}),
      });
    }
  }
  if (relations.length) m.relations = relations;
  return m;
}

export const tmdb: Provider = {
  id: 'tmdb',
  name: 'TMDB',
  attribution: 'This product uses the TMDB API but is not endorsed or certified by TMDB',
  categories: ['movie', 'series'],
  needs: ['TMDB_API_KEY'],
  browser: false,
  async search(q, ctx) {
    const path = q.category === 'movie' ? '/search/movie' : q.category === 'series' ? '/search/tv' : '/search/multi';
    const data = await call(path, { query: q.text, include_adult: 'false' }, ctx);
    if (q.category) {
      const kind = q.category === 'movie' ? 'movie' : 'tv';
      return arr(obj(data).results).map((x) => base(obj(x), kind)).filter((m): m is MediaResult => !!m).slice(0, 10);
    }
    return parseTmdbSearch(data);
  },
  async details(providerId, ctx) {
    const season = SEASON_ID.exec(providerId);
    if (season) {
      const [, show, n] = season as unknown as [string, string, string];
      const [showData, seasonData] = await Promise.all([call(`/tv/${show}`, {}, ctx), call(`/tv/${show}/season/${n}`, {}, ctx)]);
      return parseTmdbSeason(showData, seasonData, Number(n));
    }
    if (!ID.test(providerId)) return null;
    const [kind, id] = providerId.split('/') as ['movie' | 'tv', string];
    const data = await call(`/${kind}/${id}`, { append_to_response: kind === 'movie' ? 'credits,external_ids' : 'external_ids' }, ctx);
    const coll = obj(obj(data).belongs_to_collection).id;
    const collection = kind === 'movie' && count(coll, 1e10) ? await call(`/collection/${coll}`, {}, ctx).catch(() => undefined) : undefined;
    return parseTmdbDetails(kind, data, collection);
  },
};
