import { describe, expect, it } from 'vitest';
import { parseAniList } from './providers/anilist';
import { cleanQuery, pickProviders } from './service';
import { kindOf } from '../model';
import { matchesQuery } from '../library';

describe('manga search', () => {
  it('reads AniList results as manga books', () => {
    const [r] = parseAniList({ data: { Page: { media: [{
      id: 86964, siteUrl: 'https://anilist.co/manga/86964', countryOfOrigin: 'KR', chapters: 98, genres: ['Drama', 'Romance'], synonyms: ['BJ 알렉스'],
      title: { romaji: 'BJ Alex', english: null, native: 'BJ 알렉스' }, startDate: { year: 2017, month: 5, day: 1 },
      coverImage: { large: 'https://s4.anilist.co/file/cover.jpg' }, description: 'A <i>webtoon</i>.',
      staff: { edges: [{ role: 'Story & Art', node: { name: { full: 'Mingwa' } } }, { role: 'Translator', node: { name: { full: 'X' } } }] },
    }] } } });
    expect(r!).toMatchObject({ provider: 'anilist', category: 'book', subcategory: 'Manhwa', title: 'BJ Alex', creator: 'Mingwa', genre: 'Manga', released: '2017-05-01', description: 'A webtoon.' });
    expect(kindOf({ type: 'book', genre: r!.genre, tags: [] })).toBe('manga');
  });

  it('reads anime as animated films and series tagged anime', () => {
    const got = parseAniList({ data: { a: { media: [
      { id: 1, type: 'ANIME', format: 'TV', episodes: 25, duration: 24, genres: ['Action', 'Drama'], title: { romaji: 'Shingeki no Kyojin', english: 'Attack on Titan' }, studios: { nodes: [{ name: 'Wit Studio' }] } },
      { id: 2, type: 'ANIME', format: 'MOVIE', duration: 106, genres: ['Romance', 'Drama'], title: { romaji: 'Kimi no Na wa.', english: 'Your Name.' } },
    ] } } });
    expect(got[0]).toMatchObject({ category: 'series', subcategory: 'Anime', creator: 'Wit Studio', animated: true, tags: ['anime'], episodes: 25, minutes: 24 });
    expect(got[1]).toMatchObject({ category: 'movie', animated: true, minutes: 106, genre: 'Romance' });
    expect(kindOf({ type: 'series', tags: got[0]!.tags })).toBe('anime');
  });

  it('asks only AniList for manga or anime, and leaves it out of plain book, film and series searches', () => {
    const ctx = { fetch, env: {} } as never;
    expect(pickProviders(cleanQuery('bj alex', 'manga'), ctx, 'browser').map((p) => p.id)).toEqual(['anilist']);
    expect(pickProviders(cleanQuery('your name', 'anime'), ctx, 'browser').map((p) => p.id)).toEqual(['anilist']);
    for (const t of ['book', 'movie', 'series']) expect(pickProviders(cleanQuery('dune', t), ctx, 'browser').map((p) => p.id)).not.toContain('anilist');
    expect(pickProviders(cleanQuery('dune', null), ctx, 'browser').map((p) => p.id)).toContain('anilist');
  });

  it('finds manhwa when you search for manga', () => {
    const item = { id: 'a', type: 'book', title: 'BJ Алекс', tags: ['manhwa'], status: 'finished', dateFinished: '2026-12-11', createdAt: 0, updatedAt: 0 } as never;
    expect(matchesQuery(item, 'manga')).toBe(true);
  });
});
