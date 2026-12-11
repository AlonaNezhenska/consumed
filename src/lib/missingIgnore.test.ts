import { describe, expect, it } from 'vitest';
import { missingSummary } from './missing';
import type { Item } from './model';

const item = (over: Partial<Item>): Item =>
  ({ id: over.title, type: 'book', title: '', status: 'finished', dateFinished: '2026-01-01', tags: [], createdAt: 1, updatedAt: 1, genre: 'Romance', cover: new Blob(), words: 1000, ...over }) as Item;

describe('missing details, with reasons you can ignore', () => {
  const items = [item({ title: 'A', words: undefined }), item({ title: 'B', cover: undefined }), item({ title: 'C', cover: undefined, words: undefined })];

  it('lists each reason with the things it is about', () => {
    const s = missingSummary(items);
    expect(s.total).toBe(3);
    expect(s.lines.find((l) => l.key === 'book-length')?.ids).toEqual(['A', 'C']);
    expect(s.lines.find((l) => l.key === 'cover')?.ids).toEqual(['B', 'C']);
  });

  it('keeps an ignored reason listed but stops counting it', () => {
    const s = missingSummary(items, ['cover']);
    expect(s.total).toBe(2); // A and C still lack a word count; B only lacked a cover
    expect(s.lines.find((l) => l.key === 'cover')?.ignored).toBe(true);
    expect(missingSummary(items, ['cover', 'book-length']).total).toBe(0);
  });

  it('leaves out single things you set aside, and lists them so you can bring them back', () => {
    const s = missingSummary(items, [], ['C']);
    expect(s.total).toBe(2);
    expect(s.lines.find((l) => l.key === 'cover')?.ids).toEqual(['B']);
    expect(s.ignoredItems).toEqual(['C']);
  });
});

describe('filling empty details from an import', () => {
  it('adds what is empty and leaves what is set', async () => {
    const { ConsumedDB, addItem, fillEmpty } = await import('./db');
    const d = new ConsumedDB(`fill-${Date.now()}`);
    const a = await addItem({ type: 'fanfiction', title: 'Хороший дракон', dateFinished: '2026-12-10', genre: 'Romance' }, d);
    const n = await fillEmpty([{ id: a.id, patch: { words: 13711, creator: 'NoyaJt', genre: 'Fantasy' } }], d);
    const got = await d.items.get(a.id);
    expect(n).toBe(1);
    expect(got?.words).toBe(13711);
    expect(got?.creator).toBe('NoyaJt');
    expect(got?.genre).toBe('Romance');
    await d.delete();
  });
});

describe('a renamed fic', () => {
  it('takes "Old (now updated: New)" from an import, but no other title change', async () => {
    const { ConsumedDB, addItem, fillEmpty } = await import('./db');
    const d = new ConsumedDB(`rename-${Date.now()}`);
    const a = await addItem({ type: 'fanfiction', title: 'Злая шутка 2', dateFinished: '2026-12-10' }, d);
    const b = await addItem({ type: 'fanfiction', title: 'Mine', dateFinished: '2026-12-10' }, d);
    await fillEmpty([
      { id: a.id, patch: { title: 'Злая шутка 2 (now updated: Кто кого!)', words: 63162 } },
      { id: b.id, patch: { title: 'Something else' } },
    ], d);
    expect((await d.items.get(a.id))?.title).toBe('Злая шутка 2 (now updated: Кто кого!)');
    expect((await d.items.get(a.id))?.words).toBe(63162);
    expect((await d.items.get(b.id))?.title).toBe('Mine');
    await d.delete();
  });
});

describe('asking the AI only about what you care about', () => {
  it('skips ignored lines and things you set aside', async () => {
    const { wantedFields } = await import('./aiDetails');
    const fic = { id: 'a', type: 'fanfiction', title: 'X', status: 'finished', dateFinished: '2026-12-11', tags: [], createdAt: 0, updatedAt: 0 } as const;
    expect(wantedFields(fic as never)).toEqual(['genre', 'words']);
    expect(wantedFields(fic as never, ['words'])).toEqual(['genre']);
    expect(wantedFields(fic as never, ['category', 'words'])).toEqual([]);
    expect(wantedFields(fic as never, [], ['a'])).toEqual([]);
    const book = { ...fic, id: 'b', type: 'book', genre: 'Romance' };
    expect(wantedFields(book as never, ['words'])).toEqual(['pages', 'words']);
    expect(wantedFields(book as never, ['book-length'])).toEqual([]);
  });
});
