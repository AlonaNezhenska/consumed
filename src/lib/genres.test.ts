import { describe, expect, it } from 'vitest';
import { GENRES, genrePillsFor } from './genres';

describe('genre pills follow the type', () => {
  it('offers book genres for books and film genres for movies', () => {
    expect(genrePillsFor('book')).toContain('Literary fiction');
    expect(genrePillsFor('book')).not.toContain('Documentary');
    expect(genrePillsFor('movie')).toContain('Documentary');
    expect(genrePillsFor('movie')).not.toContain('Literary fiction');
  });
  it('falls back to common genres, all from the shared list', () => {
    expect(genrePillsFor('other')).toHaveLength(8);
    for (const t of ['book', 'fanfiction', 'movie', 'series', 'game', 'podcast', 'article', 'course', 'album', 'other'])
      for (const g of genrePillsFor(t)) expect(GENRES).toContain(g);
  });
});
