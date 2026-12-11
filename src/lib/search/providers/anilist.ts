/** Manga, manhwa, manhua and anime: AniList (no key, allows requests straight from the browser). */
import { guessGenre } from '../../genres';
import { arr, count, getJSON, httpsUrl, longText, obj, result, strings, text } from '../clean';
import type { MediaResult, Provider, Query } from '../types';

const FIELDS = `id siteUrl type format countryOfOrigin episodes duration genres synonyms
      title { romaji english native }
      startDate { year month day }
      coverImage { large }
      description(asHtml: false)
      staff(perPage: 3, sort: RELEVANCE) { edges { role node { name { full } } } }
      studios(isMain: true) { nodes { name } }`;

const page = (alias: string, type: 'MANGA' | 'ANIME') =>
  `${alias}: Page(perPage: $n) { media(search: $q, type: ${type}, sort: SEARCH_MATCH) { ${FIELDS} } }`;

const KIND: Record<string, string> = { KR: 'Manhwa', CN: 'Manhua', TW: 'Manhua' };

function released(d: Record<string, unknown>): string | undefined {
  const y = count(d.year, 2100);
  if (!y) return undefined;
  return [y, count(d.month, 12), count(d.day, 31)].filter(Boolean).map((n, k) => (k ? String(n).padStart(2, '0') : String(n))).join('-');
}

function one(m: unknown): MediaResult | null {
  const r = obj(m);
  const id = count(r.id, 1e9);
  const t = obj(r.title);
  const title = text(t.english) ?? text(t.romaji) ?? text(t.native);
  if (!id || !title) return null;
  const alt = [text(t.romaji), text(t.native), ...strings(r.synonyms, 4, 200)].filter((x): x is string => !!x && x !== title);
  const genres = strings(r.genres, 10);
  const common = {
    title,
    altTitles: alt.length ? [...new Set(alt)].slice(0, 5) : undefined,
    description: longText(r.description),
    released: released(obj(r.startDate)),
    genres,
    coverUrl: httpsUrl(obj(r.coverImage).large),
    url: httpsUrl(r.siteUrl),
  };
  if (r.type === 'ANIME') {
    const film = r.format === 'MOVIE';
    const studio = arr(obj(r.studios).nodes).map((n) => text(obj(n).name)).find(Boolean);
    return result('anilist', String(id), {
      ...common,
      category: film ? 'movie' : 'series',
      subcategory: 'Anime',
      creator: studio,
      genre: guessGenre(genres),
      animated: true,
      tags: ['anime'],
      minutes: count(r.duration, film ? 600 : 300),
      episodes: film ? undefined : count(r.episodes, 2_000),
    });
  }
  const people = arr(obj(r.staff).edges)
    .map((e) => obj(e))
    .filter((e) => /story|art|original/i.test(String(e.role ?? '')))
    .map((e) => text(obj(obj(e.node).name).full))
    .filter((x): x is string => !!x);
  const kind = KIND[String(r.countryOfOrigin)] ?? 'Manga';
  return result('anilist', String(id), {
    ...common,
    category: 'book',
    subcategory: kind,
    creator: [...new Set(people)].slice(0, 2).join(', ') || undefined,
    // Picking Manga as the category is what puts it on the shelf as manga volumes.
    genre: 'Manga',
    tags: [kind.toLowerCase()],
  });
}

export function parseAniList(data: unknown): MediaResult[] {
  const d = obj(obj(data).data);
  return ['m', 'a', 'Page'].flatMap((k) => arr(obj(d[k]).media).slice(0, 10)).map(one).filter((r): r is MediaResult => !!r);
}

export const aniList: Provider = {
  id: 'anilist',
  name: 'AniList',
  attribution: 'Anime and manga data and covers from AniList',
  categories: ['book', 'movie', 'series'],
  browser: true,
  async search(q: Query, ctx) {
    // Asked for one kind, the whole page is that kind; otherwise a few of each.
    const both = !q.manga && !q.anime;
    const n = both ? 4 : Math.min(10, q.limit ?? 8);
    const parts = [...(q.anime ? [] : [page('m', 'MANGA')]), ...(q.manga ? [] : [page('a', 'ANIME')])];
    const body = JSON.stringify({ query: `query ($q: String, $n: Int) { ${parts.join(' ')} }`, variables: { q: q.text, n } });
    return parseAniList(await getJSON('https://graphql.anilist.co', ctx, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } }));
  },
};
