import { describe, expect, it } from 'vitest';
import { parseHash, routeHash } from './router.svelte';

const id = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('parseHash', () => {
  it('reads known routes including home filters and library', () => {
    expect(parseHash('')).toEqual({ name: 'home', types: [], genre: null });
    expect(parseHash('#/')).toEqual({ name: 'home', types: [], genre: null });
    expect(parseHash('#/?types=book,movie&genre=Horror')).toEqual({
      name: 'home',
      types: ['book', 'movie'],
      genre: 'Horror',
    });
    expect(routeHash.home(['book', 'movie'], 'Horror')).toBe('#/?types=book%2Cmovie&genre=Horror');
    expect(parseHash('#/library')).toEqual({ name: 'list' });
    expect(parseHash(`#/item/${id}`)).toEqual({ name: 'item', id, edit: false });
    expect(parseHash(`#/item/${id}/edit`)).toEqual({ name: 'item', id, edit: true });
    expect(parseHash('#/deleted')).toEqual({ name: 'deleted' });
    expect(parseHash('#/settings')).toEqual({ name: 'settings' });
    expect(parseHash('#/year')).toEqual({ name: 'year' });
  });

  it('treats anything else as home and ignores unknown filter types', () => {
    expect(parseHash('#/item/<script>')).toEqual({ name: 'home', types: [], genre: null });
    expect(parseHash(`#/item/${id}/delete`)).toEqual({ name: 'home', types: [], genre: null });
    expect(parseHash('#/nope')).toEqual({ name: 'home', types: [], genre: null });
    expect(parseHash('#/?types=book,evil')).toEqual({ name: 'home', types: ['book'], genre: null });
  });
});
