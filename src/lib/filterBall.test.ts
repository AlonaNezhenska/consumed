import { describe, expect, it } from 'vitest';
import type { Item } from './model';
import { describeBallFace, filterHomeItems, genresForSelection, tagsForSelection, toggleTypeFilter } from './filterBall';

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: crypto.randomUUID(),
    type: 'book',
    title: 'Dracula',
    status: 'finished',
    dateFinished: '2026-12-01',
    tags: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe('filter ball logic (M14)', () => {
  const library: Item[] = [
    makeItem({ type: 'book', title: 'Dracula', genre: 'Horror' }),
    makeItem({ type: 'book', title: 'Dune', genre: 'Sci-Fi' }),
    makeItem({ type: 'movie', title: 'Alien', genre: 'Horror' }),
    makeItem({ type: 'series', title: 'Midnight Mass', genre: 'Horror' }),
    makeItem({ type: 'movie', title: 'Arrival', genre: 'Sci-Fi' }),
  ];

  it('toggles multiple types on and off', () => {
    let types = toggleTypeFilter([], 'book');
    expect(types).toEqual(['book']);
    types = toggleTypeFilter(types, 'movie');
    expect(types).toEqual(['book', 'movie']);
    types = toggleTypeFilter(types, 'book');
    expect(types).toEqual(['movie']);
  });

  it('filters to only horror books and films in three selections', () => {
    const out = filterHomeItems(library, ['book', 'movie'], 'Horror');
    expect(out.map((i) => i.title)).toEqual(['Dracula', 'Alien']);
    expect(describeBallFace(['book', 'movie'], 'Horror')).toBe('Literature + Films · Horror');
  });

  it('filters by genre across all types when no type is selected', () => {
    const out = filterHomeItems(library, [], 'Horror');
    expect(out.map((i) => i.title)).toEqual(['Dracula', 'Alien', 'Midnight Mass']);
    expect(describeBallFace([], 'Horror')).toBe('Horror');
  });

  it('lists unique sorted genres for the current type selection', () => {
    expect(genresForSelection(library, [])).toEqual(['Horror', 'Sci-Fi']);
    expect(genresForSelection(library, ['series'])).toEqual(['Horror']);
  });

  it('filters by one of your tags and lists tags most used first', () => {
    const base = { status: 'finished' as const, dateFinished: '2026-12-01', createdAt: 1, updatedAt: 1 };
    const lib = [
      { ...base, id: 'a', type: 'book' as const, title: 'A', genre: 'Fantasy', tags: ['romantasy', 'acotar'] },
      { ...base, id: 'b', type: 'book' as const, title: 'B', genre: 'Fantasy', tags: ['Romantasy'] },
      { ...base, id: 'c', type: 'book' as const, title: 'C', genre: 'Classics', tags: ['russian classics'] },
    ];
    expect(tagsForSelection(lib, [])).toEqual(['romantasy', 'acotar', 'russian classics']);
    expect(tagsForSelection(lib, [], 'Classics')).toEqual(['russian classics']);
    expect(filterHomeItems(lib, [], null, 'ROMANTASY').map((i) => i.id)).toEqual(['a', 'b']);
    expect(describeBallFace([], null, 'acotar')).toBe('#acotar');
  });
});
