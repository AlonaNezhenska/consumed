import { describe, expect, it, vi } from 'vitest';
import { parseGoogleBooks, parseOpenLibrary } from './providers/books';
import { parseTmdbDetails, parseTmdbSearch, parseTmdbSeason, typicalRuntime } from './providers/tmdb';
import { parseIgdbGame } from './providers/games';
import { parseItunes, parseListenNotes } from './providers/audio';
import { abstractFrom, parseCrossref, parseOpenAlex } from './providers/papers';
import { checkLink, isPublicHost, parsePage } from './providers/url';
import { categoryOf } from './providers/wikidata';
import { Limiter, TTLCache, cleanQuery, mergeResults, pickProviders, rank } from './service';
import { handleApi, isImageHost } from './api';
import { date, longText, stripTags } from './clean';
import type { MediaResult } from './types';
import { cleanLinks, cleanMeta, findByHint, findDuplicate, metaFromResult } from '../meta';
import { validateItem } from '../model';

describe('every source becomes the same shape', () => {
  it('Open Library: work id, ISBN, cover, series', () => {
    const [r] = parseOpenLibrary({ docs: [{ key: '/works/OL893415W', title: 'Dune', author_name: ['Frank Herbert'], first_publish_year: 1965, cover_i: 12, isbn: ['0441013597', '9780441013593'], subject: ['Science fiction'], series: ['Dune Chronicles'] }] });
    expect(r).toMatchObject({
      key: 'openlibrary:OL893415W', category: 'book', title: 'Dune', creator: 'Frank Herbert', released: '1965',
      identifiers: { openlibrary: 'OL893415W', isbn: '9780441013593' },
      relations: [{ kind: 'part_of', title: 'Dune Chronicles' }],
    });
    expect(r!.coverUrl).toMatch(/^https:\/\/covers\.openlibrary\.org\/b\/id\/12-M\.jpg/);
  });

  it('Google Books: description without HTML, https cover, publisher', () => {
    const [r] = parseGoogleBooks({ items: [{ id: 'B1hSG45JCX4C', volumeInfo: { title: 'Dune', authors: ['Frank Herbert'], publishedDate: '2005-08-02', description: '<p>Set on the <b>desert</b> planet&nbsp;Arrakis</p>', publisher: 'Penguin', pageCount: 896, imageLinks: { thumbnail: 'http://books.google.com/books/content?id=B1h&img=1&edge=curl' }, industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780441172719' }] } }] });
    expect(r).toMatchObject({ description: 'Set on the desert planet Arrakis', publisher: 'Penguin', pages: 896, released: '2005-08-02', identifiers: { isbn: '9780441172719' } });
    expect(r!.coverUrl).toBe('https://books.google.com/books/content?id=B1h&img=1');
  });

  it('TMDB: films and shows, posters, seasons as their own entries, collection order', () => {
    const list = parseTmdbSearch({ results: [
      { media_type: 'tv', id: 15260, name: 'Adventure Time', first_air_date: '2010-04-05', genre_ids: [16, 10759], poster_path: '/abc12.jpg' },
      { media_type: 'person', id: 1, name: 'Someone' },
    ] });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ category: 'series', subcategory: 'Animated series', coverUrl: 'https://image.tmdb.org/t/p/w342/abc12.jpg' });
    const show = parseTmdbDetails('tv', { id: 15260, name: 'Adventure Time', created_by: [{ name: 'Pendleton Ward' }], number_of_episodes: 283, seasons: [{ season_number: 0, name: 'Specials' }, { season_number: 1, name: 'Season 1', air_date: '2010-04-05' }], external_ids: { wikidata_id: 'Q53093' } });
    expect(show).toMatchObject({ creator: 'Pendleton Ward', episodes: 283, identifiers: { wikidata: 'Q53093' } });
    expect(show!.relations).toEqual([expect.objectContaining({ kind: 'has_part', title: 'Adventure Time: Season 1', providerId: 'tv/15260/season/1' })]);
    const film = parseTmdbDetails('movie', { id: 2, title: 'Two', release_date: '2002-01-01', runtime: 100, credits: { crew: [{ job: 'Director', name: 'D' }] } }, { parts: [{ id: 1, title: 'One', release_date: '2000-01-01' }, { id: 2, title: 'Two' }, { id: 3, title: 'Three', release_date: '2004-01-01' }] });
    expect(film!.relations!.map((h) => [h.kind, h.title])).toEqual([['prequel', 'One'], ['sequel', 'Three']]);
  });

  it('IGDB: developer, publisher, cover, expansions and series', () => {
    const r = parseIgdbGame({ id: 1942, name: 'The Witcher 3', first_release_date: 1431993600, cover: { image_id: 'co1wyy' }, involved_companies: [{ developer: true, company: { name: 'CD Projekt Red' } }, { publisher: true, company: { name: 'CD Projekt' } }], expansions: [{ id: 22, name: 'Blood and Wine' }], collections: [{ games: [{ id: 1, name: 'The Witcher', first_release_date: 1193875200 }] }] });
    expect(r).toMatchObject({ creator: 'CD Projekt Red', publisher: 'CD Projekt', released: '2015-05-19', coverUrl: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co1wyy.jpg' });
    expect(r!.relations!.map((h) => h.kind)).toEqual(['has_part', 'prequel']);
  });

  it('iTunes: one entry per show, audiobooks are books, bigger artwork', () => {
    const shows = parseItunes('series', { results: [
      { artistId: 1, artistName: 'Adventure Time', collectionName: 'Vol. 1', artworkUrl100: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg', releaseDate: '2015-01-01T00:00:00Z' },
      { artistId: 1, artistName: 'Adventure Time', collectionName: 'Vol. 2' },
    ] });
    expect(shows).toHaveLength(1);
    expect(shows[0]).toMatchObject({ title: 'Adventure Time', coverUrl: 'https://is1-ssl.mzstatic.com/a/400x400bb.jpg' });
    expect(shows[0]!.released).toBeUndefined();
    expect(shows[0]!.description).toBeUndefined();
    const [book] = parseItunes('audiobook', { results: [{ collectionId: 5, collectionName: 'Dune', artistName: 'Frank Herbert' }] });
    expect(book).toMatchObject({ category: 'book', audiobook: true, subcategory: 'Audiobook' });
  });

  it('Listen Notes, Crossref and OpenAlex', () => {
    const [pod] = parseListenNotes({ results: [{ id: 'a'.repeat(32), title_original: 'Pod', publisher_original: 'Host', total_episodes: 40, image: 'https://cdn-images-1.listennotes.com/x.jpg' }] });
    expect(pod).toMatchObject({ category: 'podcast', episodes: 40, creator: 'Host' });
    const [paper] = parseCrossref({ message: { items: [{ DOI: '10.48550/arXiv.1706.03762', title: ['Attention Is All You Need'], author: [{ given: 'Ashish', family: 'Vaswani' }], issued: { 'date-parts': [[2017, 6, 12]] }, type: 'posted-content', abstract: '<jats:p>The dominant models…</jats:p>' }] } });
    expect(paper).toMatchObject({ subcategory: 'Preprint', released: '2017-06-12', creator: 'Ashish Vaswani', identifiers: { doi: '10.48550/arxiv.1706.03762' }, description: 'The dominant models…' });
    expect(abstractFrom({ world: [1], Hello: [0] })).toBe('Hello world');
    const [oa] = parseOpenAlex({ results: [{ id: 'https://openalex.org/W123', display_name: 'Paper', doi: 'https://doi.org/10.1234/X', publication_year: 2020 }] });
    expect(oa).toMatchObject({ key: 'openalex:W123', identifiers: { doi: '10.1234/x', openalex: 'W123' } });
  });

  it('Wikidata seasons and written works have a kind', () => {
    const claims = (q: string) => ({ P31: [{ mainsnak: { datavalue: { value: { id: q } } } }] });
    expect(categoryOf(claims('Q3464665'))).toBe('series');
    expect(categoryOf(claims('Q8261'))).toBe('book');
    expect(categoryOf(claims('Q5'))).toBeUndefined();
  });

  it('keeps only sensible values', () => {
    expect(date('+2010-04-05T00:00:00Z')).toBe('2010-04-05');
    expect(date('2010-00-00')).toBe('2010');
    expect(date(1431993600)).toBe('2015-05-19');
    expect(date('soon')).toBeUndefined();
    expect(stripTags('a &amp; b &#39;c&#39;<script>x</script>')).toBe("a & b 'c'x");
    expect(longText('word '.repeat(1000), 20)).toMatch(/…$/);
  });
});

describe('one list from many sources', () => {
  const r = (p: Partial<MediaResult> & Pick<MediaResult, 'provider' | 'providerId' | 'title'>): MediaResult => ({ key: `${p.provider}:${p.providerId}`, category: 'book', ...p });

  it('merges the same thing from two sources, filling gaps but keeping both ids', () => {
    const out = mergeResults([
      r({ provider: 'googlebooks', providerId: 'g1', title: 'Dune', identifiers: { isbn: '9780441172719' }, description: 'From Google' }),
      r({ provider: 'openlibrary', providerId: 'OL1W', title: 'Dune', identifiers: { isbn: '9780441172719', openlibrary: 'OL1W' }, coverUrl: 'https://covers.openlibrary.org/b/id/1-M.jpg', description: 'From OL' }),
      r({ provider: 'openlibrary', providerId: 'OL2W', title: 'Dune Messiah' }),
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ provider: 'googlebooks', description: 'From Google', coverUrl: expect.stringContaining('openlibrary'), identifiers: { openlibrary: 'OL1W' }, also: [{ provider: 'openlibrary', providerId: 'OL1W' }] });
  });

  it('does not merge different kinds or years far apart', () => {
    expect(mergeResults([
      r({ provider: 'itunes', providerId: 'a', title: 'Dune', category: 'movie', released: '1984' }),
      r({ provider: 'wikidata', providerId: 'b', title: 'Dune', category: 'movie', released: '2021' }),
      r({ provider: 'openlibrary', providerId: 'c', title: 'Dune' }),
    ])).toHaveLength(3);
  });

  it('ranks exact titles and ISBN matches first', () => {
    const list = [r({ provider: 'openlibrary', providerId: '1', title: 'Dune Messiah' }), r({ provider: 'openlibrary', providerId: '2', title: 'Dune' })];
    expect(rank(list, { text: 'dune' })[0]!.title).toBe('Dune');
    const isbn = [r({ provider: 'openlibrary', providerId: '1', title: 'A' }), r({ provider: 'openlibrary', providerId: '2', title: 'B', identifiers: { isbn: '9780441172719' } })];
    expect(rank(isbn, { text: '978-0-441-17271-9' })[0]!.title).toBe('B');
  });

  it('uses keyed sources only when their keys are set, and papers only when asked', () => {
    const ids = (env: Record<string, string>, category?: 'movie' | 'article') =>
      pickProviders({ text: 'x', ...(category ? { category } : {}) }, { fetch, env }, 'server').map((p) => p.id);
    expect(ids({})).not.toContain('tmdb');
    expect(ids({})).not.toContain('crossref');
    expect(ids({ TMDB_API_KEY: 'k' })).toContain('tmdb');
    expect(ids({ TMDB_API_KEY: 'k' }, 'movie')).not.toContain('wikidata');
    expect(ids({}, 'article')).toEqual(['crossref', 'openalex']);
    expect(pickProviders({ text: 'x' }, { fetch, env: { TMDB_API_KEY: 'k' } }, 'browser').map((p) => p.id)).not.toContain('tmdb');
  });

  it('caches for a while and limits requests per minute', () => {
    const c = new TTLCache<number>(1000, 2);
    c.set('a', 1);
    c.set('b', 2);
    c.set('c', 3);
    expect(c.get('a')).toBeUndefined();
    expect(c.get('c')).toBe(3);
    const l = new Limiter(() => 2);
    expect([l.take('x', 0), l.take('x', 1), l.take('x', 2), l.take('x', 61_000)]).toEqual([true, true, false, true]);
  });

  it('cleans what is searched for', () => {
    expect(cleanQuery('  dune   messiah ', 'book')).toMatchObject({ text: 'dune messiah', category: 'book' });
    expect(cleanQuery('dune', 'nonsense').category).toBeUndefined();
    expect(() => cleanQuery(' ', null)).toThrow();
  });
});

describe('adding from a link', () => {
  it('never reads private addresses', () => {
    for (const h of ['localhost', '127.0.0.1', '10.0.0.5', '192.168.0.15', '172.20.1.1', '169.254.169.254', '[::1]', 'printer.local', 'intranet']) {
      expect(isPublicHost(h), h).toBe(false);
    }
    expect(isPublicHost('archiveofourown.org')).toBe(true);
    expect(() => checkLink('file:///etc/passwd')).toThrow();
    expect(() => checkLink('https://user:pw@example.com')).toThrow();
    expect(checkLink('http://example.com/a').protocol).toBe('https:');
  });

  it('reads an AO3 work page: title, author, summary, words, fandom', () => {
    const html = `<html><head><title>x</title></head><body>
      <dd class="fandom tags"><ul><li><a class="tag" href="/t">Adventure Time</a></li></ul></dd>
      <h2 class="title heading">  Lemonhope Returns </h2>
      <a rel="author" href="/u">someone</a>
      <div class="summary module"><h3>Summary:</h3><blockquote class="userstuff"><p>A <i>story</i>.</p></blockquote></div>
      <dd class="words">12,345</dd><dd class="published">2021-03-04</dd></body></html>`;
    const r = parsePage(html, new URL('https://archiveofourown.org/works/1#x'));
    expect(r).toMatchObject({ category: 'fanfiction', title: 'Lemonhope Returns', creator: 'someone', description: 'A story.', words: 12345, subcategory: 'Adventure Time', released: '2021-03-04', url: 'https://archiveofourown.org/works/1' });
  });

  it('reads a course or article page from its meta tags', () => {
    const r = parsePage('<meta property="og:title" content="Learning How to Learn"><meta name="description" content="A course.">', new URL('https://www.coursera.org/learn/x'));
    expect(r).toMatchObject({ category: 'course', title: 'Learning How to Learn', description: 'A course.', publisher: 'Coursera' });
    expect(parsePage('<title>Blog post</title>', new URL('https://blog.example.com/p')).category).toBe('article');
  });
});

describe('the search API', () => {
  const call = (path: string, fetchImpl: typeof fetch = vi.fn() as never) =>
    handleApi(new Request(`http://localhost${path}`), { env: {}, fetch: fetchImpl, client: `t${Math.random()}` });

  it('checks every input and never echoes it', async () => {
    expect((await call('/api/search?q=')).status).toBe(400);
    expect((await call('/api/details?provider=evil&id=1&type=book')).status).toBe(400);
    expect((await call('/api/details?provider=tmdb&id=<script>&type=movie')).status).toBe(400);
    expect((await call('/api/image?u=https://evil.example/x.jpg')).status).toBe(400);
    expect((await call('/api/nope')).status).toBe(404);
    const body = await (await call('/api/link?u=http://127.0.0.1/admin')).json();
    expect(JSON.stringify(body)).not.toContain('127.0.0.1');
  });

  it('answers with one merged list and says which sources were used', async () => {
    const fake = vi.fn(async (u: RequestInfo | URL) => {
      const url = String(u);
      const body = url.includes('openlibrary.org')
        ? { docs: [{ key: '/works/OL1W', title: 'Dune', author_name: ['Frank Herbert'] }] }
        : url.includes('itunes') ? { results: [] } : { search: [] };
      return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
    });
    const res = await call('/api/search?q=dune%20zz', fake as never);
    const json = await res.json();
    expect(json.results[0]).toMatchObject({ title: 'Dune', provider: 'openlibrary' });
    expect(json.sources.map((s: { id: string }) => s.id)).toEqual(['openlibrary']);
  });

  it('only fetches covers from known image hosts', () => {
    expect(isImageHost('https://image.tmdb.org/t/p/w342/a.jpg')).toBe(true);
    expect(isImageHost('https://is1-ssl.mzstatic.com/a.jpg')).toBe(true);
    expect(isImageHost('http://image.tmdb.org/a.jpg')).toBe(false);
    expect(isImageHost('https://image.tmdb.org.evil.com/a.jpg')).toBe(false);
  });
});

describe('what is kept with an item', () => {
  const result: MediaResult = {
    key: 'tmdb:tv/15260', provider: 'tmdb', providerId: 'tv/15260', category: 'series', title: 'Adventure Time',
    creator: 'Pendleton Ward', released: '2010-04-05', identifiers: { tmdb: 'tv/15260', wikidata: 'Q53093' },
    also: [{ provider: 'wikidata', providerId: 'Q53093' }], description: 'Finn and Jake.', url: 'https://www.themoviedb.org/tv/15260',
  };

  it('keeps the source, ids and the original details, and survives validation', () => {
    const meta = metaFromResult(result);
    expect(meta).toMatchObject({ source: { provider: 'tmdb', id: 'tv/15260' }, original: { title: 'Adventure Time', creator: 'Pendleton Ward' } });
    const v = validateItem({ type: 'series', title: 'Adventure Time (my copy)', meta, links: [{ to: 'x', kind: 'has_part' }, { to: 'x', kind: 'has_part' }, { to: 'y', kind: 'nope' }] });
    expect(v.ok && v.value.meta?.original?.title).toBe('Adventure Time');
    expect(v.ok && v.value.links).toEqual([{ to: 'x', kind: 'has_part' }]);
  });

  it('drops anything odd', () => {
    expect(cleanMeta({ source: { provider: 'evil', id: 'x' }, released: 'yesterday', identifiers: { ssn: '1' } })).toBeUndefined();
    expect(cleanMeta({ source: { provider: 'tmdb', id: 'x', url: 'javascript:alert(1)' } })).toEqual({ source: { provider: 'tmdb', id: 'x' } });
    expect(cleanLinks('nope')).toBeUndefined();
  });

  it('finds an item you already have, by any database id or ISBN, or by title when added by hand', () => {
    const items = [
      { id: '1', type: 'series' as const, title: 'Adventure Time', meta: { source: { provider: 'wikidata' as const, id: 'Q53093' } } },
      { id: '2', type: 'book' as const, title: 'The Hobbit' },
    ];
    expect(findDuplicate(items, result)?.id).toBe('1');
    expect(findDuplicate(items, { ...result, provider: 'openlibrary', providerId: 'OL1W', category: 'book', title: 'Hobbit', also: [], identifiers: {} })?.id).toBe('2');
    expect(findDuplicate(items, { ...result, provider: 'itunes', providerId: 'x', also: [], identifiers: {}, title: 'Other' })).toBeUndefined();
    expect(findByHint(items, { title: 'adventure time', category: 'series' })?.id).toBe('1');
  });
});

describe('TMDB episode lengths and seasons', () => {
  it('reads a show’s episode length from its latest episode when TMDB leaves the usual field empty', () => {
    const m = parseTmdbDetails('tv', { id: 60625, name: 'Rick and Morty', first_air_date: '2013-12-02', genres: [{ name: 'Animation' }, { name: 'Comedy' }], episode_run_time: [], last_episode_to_air: { runtime: 23 }, next_episode_to_air: { runtime: 25 } });
    expect(m?.minutes).toBe(25);
    expect(m?.animated).toBe(true);
  });

  it('makes one season its own entry, with the show’s genres and the usual episode length', () => {
    const show = { id: 15260, name: 'Adventure Time', first_air_date: '2010-04-05', genres: [{ name: 'Animation' }, { name: 'Sci-Fi & Fantasy' }], poster_path: '/showposter1.jpg' };
    const season = { name: 'Season 2', air_date: '2010-10-11', poster_path: '/seasonposter2.jpg', episodes: [{ runtime: 11 }, { runtime: 11 }, { runtime: 22 }, { runtime: null }] };
    const m = parseTmdbSeason(show, season, 2);
    expect(m).toMatchObject({ title: 'Adventure Time: Season 2', providerId: 'tv/15260/season/2', category: 'series', episodes: 4, minutes: 11, animated: true, released: '2010-10-11' });
    expect(m?.coverUrl).toContain('seasonposter2');
    expect(m?.relations).toBeUndefined();
  });

  it('takes the middle running time, ignoring nonsense', () => {
    expect(typicalRuntime([22, 11, 11, -3, 'x', 5000])).toBe(11);
    expect(typicalRuntime([])).toBeUndefined();
  });
});

describe('TMDB aired episodes', () => {
  it('leaves out a season that has not started', async () => {
    const { airedEpisodes } = await import('./providers/tmdb');
    // Avatar: Seven Havens: season 1 (13) aired, season 2 (13) announced.
    const show = { number_of_episodes: 26, seasons: [{ season_number: 1, episode_count: 13 }, { season_number: 2, episode_count: 13 }], last_episode_to_air: { season_number: 1, episode_number: 13 } };
    expect(airedEpisodes(show)).toBe(13);
    // Mid-season: 10 + 4.
    expect(airedEpisodes({ number_of_episodes: 20, seasons: [{ season_number: 0, episode_count: 3 }, { season_number: 1, episode_count: 10 }, { season_number: 2, episode_count: 10 }], last_episode_to_air: { season_number: 2, episode_number: 4 } })).toBe(14);
    expect(airedEpisodes({ number_of_episodes: 8 })).toBeUndefined();
  });
});
