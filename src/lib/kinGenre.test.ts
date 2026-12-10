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
