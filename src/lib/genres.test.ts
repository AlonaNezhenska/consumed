import { describe, expect, it, vi } from 'vitest';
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

describe('romance genres and your own', () => {
  it('offers Romantasy and Dark romance for books and recognises them', async () => {
    const { genrePillsFor, guessGenre } = await import('./genres');
    expect(genrePillsFor('book')).toContain('Romantasy');
    expect(genrePillsFor('book')).toContain('Dark romance');
    expect(guessGenre(['Romantasy'])).toBe('Romantasy');
    expect(guessGenre(['Dark romance'])).toBe('Dark romance');
  });

  it('remembers a genre you add yourself, once', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    const { addCustomGenre, loadCustomGenres } = await import('./genres');
    addCustomGenre('Cozy mystery');
    addCustomGenre('cozy mystery');
    addCustomGenre('Fantasy');
    expect(loadCustomGenres()).toEqual(['Cozy mystery']);
    vi.unstubAllGlobals();
  });
});

import { guessGenre } from './genres';
import { vagueGenre } from './findCover';
import type { Item } from './model';

describe('guessing a category', () => {
  it("doesn't call every novel literary fiction", () => {
    expect(guessGenre(['Fiction'])).toBeUndefined();
    expect(guessGenre(['Fantasy', 'Fiction'])).toBe('Fantasy');
    expect(guessGenre(['Suspense & Thriller'])).toBe('Thriller');
    expect(guessGenre(['Literary Fiction'])).toBe('Literary fiction');
  });

  it('spots an old guess made only from "Fiction"', () => {
    const base = { id: 'x', type: 'book', title: 'Dune', status: 'finished', dateFinished: '2026-01-01', tags: [], createdAt: 1, updatedAt: 1 } as Item;
    expect(vagueGenre({ ...base, genre: 'Literary fiction', meta: { genres: ['Fiction'] } } as Item)).toBe(true);
    expect(vagueGenre({ ...base, genre: 'Literary fiction' })).toBe(false);
    expect(vagueGenre({ ...base, genre: 'Literary fiction', meta: { genres: ['Literary Fiction'] } } as Item)).toBe(false);
  });
});
