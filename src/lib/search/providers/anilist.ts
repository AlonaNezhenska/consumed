/** Manga, manhwa and manhua: AniList (no key, allows requests straight from the browser). */
import { arr, count, getJSON, httpsUrl, longText, obj, result, strings, text } from '../clean';
import type { MediaResult, Provider, Query } from '../types';

const QUERY = `query ($q: String, $n: Int) {
  Page(perPage: $n) {
    media(search: $q, type: MANGA, sort: SEARCH_MATCH) {
      id siteUrl countryOfOrigin chapters volumes genres synonyms
      title { romaji english native }
      startDate { year month day }
      coverImage { large }
      description(asHtml: false)
      staff(perPage: 3, sort: RELEVANCE) { edges { role node { name { full } } } }
    }
  }
}`;

const KIND: Record<string, string> = { KR: 'Manhwa', CN: 'Manhua', TW: 'Manhua' };

export function parseAniList(data: unknown): MediaResult[] {
  const out: MediaResult[] = [];
  for (const m of arr(obj(obj(obj(data).data).Page).media).slice(0, 10)) {
    const r = obj(m);
    const id = count(r.id, 1e9);
    const t = obj(r.title);
    const title = text(t.english) ?? text(t.romaji) ?? text(t.native);
    if (!id || !title) continue;
    const alt = [text(t.romaji), text(t.native), ...strings(r.synonyms, 4, 200)].filter((x): x is string => !!x && x !== title);
    const d = obj(r.startDate);
    const y = count(d.year, 2100);
    const released = y ? [y, count(d.month, 12), count(d.day, 31)].filter(Boolean).map((n, k) => (k ? String(n).padStart(2, '0') : String(n))).join('-') : undefined;
    const people = arr(obj(r.staff).edges)
      .map((e) => obj(e))
      .filter((e) => /story|art|original/i.test(String(e.role ?? '')))
      .map((e) => text(obj(obj(e.node).name).full))
      .filter((x): x is string => !!x);
    out.push(result('anilist', String(id), {
      category: 'book',
      subcategory: KIND[String(r.countryOfOrigin)] ?? 'Manga',
      title,
      altTitles: alt.length ? [...new Set(alt)].slice(0, 5) : undefined,
      description: longText(r.description),
      creator: [...new Set(people)].slice(0, 2).join(', ') || undefined,
      released,
      genres: strings(r.genres, 10),
      // Picking Manga as the category is what puts it on the shelf as manga volumes.
      genre: 'Manga',
      coverUrl: httpsUrl(obj(r.coverImage).large),
      url: httpsUrl(r.siteUrl),
    }));
  }
  return out;
}

export const aniList: Provider = {
  id: 'anilist',
  name: 'AniList',
  attribution: 'Manga data and covers from AniList',
  categories: ['book'],
  browser: true,
  async search(q: Query, ctx) {
    const body = JSON.stringify({ query: QUERY, variables: { q: q.text, n: Math.min(10, q.limit ?? 8) } });
    return parseAniList(await getJSON('https://graphql.anilist.co', ctx, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } }));
  },
};
