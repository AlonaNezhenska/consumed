import { describe, expect, it } from 'vitest';
import { genreFromLinks } from './findCover';
import type { Item } from './model';

const item = (id: string, over: Partial<Item> = {}): Item =>
  ({ id, type: 'series', title: id, status: 'finished', dateFinished: '2026-01-01', createdAt: 1, updatedAt: 1, ...over }) as Item;

describe('genre from linked things', () => {
  it('gives a season its show’s genre, preferring the show over a loosely related title', () => {
    const show = item('show', { genre: 'Comedy' });
    const other = item('other', { genre: 'Horror' });
    const season = item('s1', { links: [{ to: 'other', kind: 'related' }, { to: 'show', kind: 'part_of' }] });
    expect(genreFromLinks(season, [show, other, season])).toBe('Comedy');
  });

  it('falls back to anything linked, and skips deleted or genre-less ones', () => {
    const gone = item('gone', { genre: 'Drama', deletedAt: 5 });
    const blank = item('blank');
    const loose = item('loose', { genre: 'Fantasy' });
    const x = item('x', { links: [{ to: 'gone', kind: 'sequel' }, { to: 'blank', kind: 'part_of' }, { to: 'loose', kind: 'related' }] });
    expect(genreFromLinks(x, [gone, blank, loose, x])).toBe('Fantasy');
    expect(genreFromLinks(item('alone'), [])).toBeUndefined();
  });
});

describe('episode counts', () => {
  it('fills the count for any series with no tracker and no count yet', async () => {
    const { needsEpisodes } = await import('./findCover');
    const { addItem, fillBlanks, db } = await import('./db');
    expect(needsEpisodes(item('a', { status: 'finished' }))).toBe(true);
    expect(needsEpisodes(item('b', { status: 'want' }))).toBe(true);
    expect(needsEpisodes(item('c', { status: 'in_progress' }))).toBe(true);
    expect(needsEpisodes(item('f', { status: 'in_progress', seasons: [{ n: 1, episodes: 10, watched: [1] }] }))).toBe(false);
    expect(needsEpisodes(item('d', { status: 'finished', episodes: 5 }))).toBe(false);
    expect(needsEpisodes(item('e', { type: 'movie', status: 'finished' }))).toBe(false);

    const s = await addItem({ type: 'series', title: 'Show', status: 'finished', dateFinished: '2026-01-01' });
    await fillBlanks(s.id, { episodes: 11 });
    expect((await db.items.get(s.id))?.episodes).toBe(11);
    await fillBlanks(s.id, { episodes: 40 });
    expect((await db.items.get(s.id))?.episodes).toBe(11); // never overwrites
  });
});

import { guessGenre as pickMain, genrePillsFor } from './genres';
describe('main category', () => {
  it('keeps the source order for a short genre list', () => {
    expect(pickMain(['Action', 'Crime', 'Drama', 'Thriller'])).toBe('Action');
    expect(pickMain(['Drama', 'Romance'])).toBe('Drama');
    expect(pickMain(['Action & Adventure', 'Sci-Fi & Fantasy'])).toBe('Action');
    expect(pickMain(['Animation', 'Comedy'])).toBe('Comedy');
  });
  it('picks the most telling one from a long subject list', () => {
    expect(pickMain(['Fiction', 'Love stories', 'Magic', 'Fantasy fiction', 'Romantic fantasy', 'Dragons', 'Young adult'])).toBe('Romantasy');
  });
  it('offers Action for every type', () => {
    for (const t of ['book', 'fanfiction', 'movie', 'series', 'game', 'podcast', 'article', 'course']) expect(genrePillsFor(t)).toContain('Action');
  });
});
