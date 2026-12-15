import { describe, expect, it } from 'vitest';
import { addPiece, defaultState, makePiece, moveToMainShelves } from './decor/store';
import { draftFromItem, kindOfDraft, setKind, type Draft } from './draft';
import { filterHomeItems, genresForSelection } from './filterBall';
import { mainGenre } from './genres';
import type { Item } from './model';

const item = (id: string, genre: string, type: Item['type'] = 'book', tags: string[] = []): Item =>
  ({ id, type, title: id, genre, tags, status: 'finished', dateFinished: '2026-01-01', createdAt: 1, updatedAt: 1 }) as Item;

describe('what was kept for a subgenre’s own shelf', () => {
  it('moves to the genre’s shelf, losing nothing', () => {
    const s = defaultState();
    addPiece(s, 'genre:Romantasy', makePiece('tulip')!);
    const l = s.layouts[s.active]!;
    const before = Object.values(l.shelves).flat().length;
    l.order['genre:Romantasy'] = ['b', 'c'];
    l.order['genre:Fantasy'] = ['a', 'b'];
    l.shelfThemes['genre:Romantasy'] = 'forest';
    l.order['year:2026'] = ['a'];
    moveToMainShelves(s, (g) => mainGenre(g, []));
    expect(l.shelves['genre:Fantasy']).toHaveLength(before);
    expect(l.shelves['genre:Romantasy']).toBeUndefined();
    expect(l.order).toEqual({ 'genre:Fantasy': ['a', 'b', 'c'], 'year:2026': ['a'] });
    expect(l.shelfThemes).toEqual({ 'genre:Fantasy': 'forest' });
  });

  it('keeps what does not fit where it was', () => {
    const s = defaultState();
    const l = s.layouts[s.active]!;
    const kind = makePiece('tulip')!;
    while (addPiece(s, 'genre:Fantasy', { ...kind, uid: `f${l.shelves['genre:Fantasy']?.length ?? 0}` }));
    addPiece(s, 'genre:Romantasy', { ...kind, uid: 'extra' });
    moveToMainShelves(s, (g) => mainGenre(g, []));
    expect(l.shelves['genre:Romantasy']?.map((p) => p.uid)).toEqual(['extra']);
  });
});

describe('types in the form', () => {
  const draft = (over: Partial<Draft> = {}): Draft => ({ ...draftFromItem({ ...item('x', ''), tags: [] }), ...over });
  it('manga and anime are marks on a book and a series, and other tags stay', () => {
    const d = draft({ type: 'series', tags: 'slow burn' });
    setKind(d, 'manga');
    expect([d.type, d.tags, kindOfDraft(d)]).toEqual(['book', 'manga, slow burn', 'manga']);
    setKind(d, 'anime');
    expect([d.type, d.tags, d.animated, kindOfDraft(d)]).toEqual(['series', 'anime, slow burn', true, 'anime']);
    setKind(d, 'book');
    expect([d.type, d.tags, kindOfDraft(d)]).toEqual(['book', 'slow burn', 'book']);
  });
  it('an anime film stays a film', () => {
    const d = draft({ type: 'movie' });
    setKind(d, 'anime');
    expect([d.type, kindOfDraft(d)]).toEqual(['movie', 'anime']);
  });
});

describe('filter ball genres', () => {
  const list = [item('a', 'Fantasy'), item('b', 'Romantasy'), item('c', 'Horror')];
  it('a genre takes in its subgenres; a subgenre is only itself', () => {
    expect(filterHomeItems(list, [], 'Fantasy').map((i) => i.id).sort()).toEqual(['a', 'b']);
    expect(filterHomeItems(list, [], 'Romantasy').map((i) => i.id)).toEqual(['b']);
  });
  it('subgenres show up once their genre is chosen', () => {
    expect(genresForSelection(list, [])).toEqual(['Fantasy', 'Horror']);
    expect(genresForSelection(list, [], 'Fantasy')).toEqual(['Fantasy', 'Romantasy', 'Horror']);
    expect(genresForSelection(list, [], 'Romantasy')).toEqual(['Fantasy', 'Romantasy', 'Horror']);
  });
});
