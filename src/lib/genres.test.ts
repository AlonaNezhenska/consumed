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

import { guessGenre, isAnimated } from './genres';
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

import { validateItem } from './model';
import { ConsumedDB } from './db';
import Dexie from 'dexie';

describe('animated is a mark, not a genre', () => {
  it('spots animation in a source\'s genres and never guesses it as a genre', () => {
    expect(isAnimated(['Animation', 'Family'])).toBe(true);
    expect(isAnimated(['Anime'])).toBe(true);
    expect(isAnimated(['Animal stories', 'Drama'])).toBe(false);
    expect(guessGenre(['Animation', 'Fantasy'])).toBe('Fantasy');
    expect(GENRES).not.toContain('Animation');
  });

  it('turns an old "Animation" genre into the mark, for films and series only', () => {
    const film = validateItem({ type: 'movie', title: 'Spirited Away', genre: 'Animation' });
    expect(film.ok && film.value.animated).toBe(true);
    expect(film.ok && film.value.genre).toBeUndefined();
    const book = validateItem({ type: 'book', title: 'x', genre: 'Animation', animated: true });
    expect(book.ok && book.value.animated).toBeUndefined();
  });

  it('moves stored items over when the database upgrades', async () => {
    const name = 'anim-upgrade';
    const old = new Dexie(name);
    old.version(3).stores({ items: 'id, type, status, dateFinished, updatedAt, deletedAt, *tags, genre', groups: 'id, updatedAt, deletedAt, *itemIds' });
    await old.table('items').bulkAdd([
      { id: 'a', type: 'movie', title: 'Spirited Away', status: 'finished', dateFinished: '2026-01-01', tags: [], genre: 'Animation', meta: { genres: ['Animation', 'Fantasy', 'Family'] }, createdAt: 1, updatedAt: 1 },
      { id: 'b', type: 'series', title: 'Bluey', status: 'finished', dateFinished: '2026-01-01', tags: [], genre: 'Animation', createdAt: 1, updatedAt: 1 },
      { id: 'c', type: 'movie', title: 'Alien', status: 'finished', dateFinished: '2026-01-01', tags: [], genre: 'Horror', createdAt: 1, updatedAt: 1 },
    ]);
    old.close();
    const d = new ConsumedDB(name);
    const items = await d.items.toArray();
    expect(items.map((i) => [i.id, i.genre, i.animated])).toEqual([['a', 'Fantasy', true], ['b', undefined, true], ['c', 'Horror', undefined]]);
    await d.delete();
  });
});
