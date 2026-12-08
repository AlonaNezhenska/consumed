import { describe, expect, it } from 'vitest';
import { firstPage, isAllQuote, mark, normalize, quotesOf, validatePages, type Run } from './page';

const runs: Run[] = [{ t: 'Fear is the mind-killer.' }];

describe('text runs', () => {
  it('highlights part of the text and joins neighbours', () => {
    const a = mark(runs, 0, 4, { hl: 'pink' });
    expect(a).toEqual([{ t: 'Fear', hl: 'pink' }, { t: ' is the mind-killer.' }]);
    const b = mark(a, 4, 7, { hl: 'pink' });
    expect(b).toEqual([{ t: 'Fear is', hl: 'pink' }, { t: ' the mind-killer.' }]);
    expect(mark(b, 0, 24, { hl: null })).toEqual(runs);
  });

  it('marks quotes independently of highlights', () => {
    const a = mark(mark(runs, 0, 4, { hl: 'mint' }), 0, 24, { q: true });
    expect(a).toEqual([{ t: 'Fear', hl: 'mint', q: true }, { t: ' is the mind-killer.', q: true }]);
    expect(isAllQuote(a, 2, 10)).toBe(true);
    expect(isAllQuote(mark(a, 5, 7, { q: false }), 2, 10)).toBe(false);
    expect(normalize([{ t: '' }, { t: 'a' }, { t: 'b' }])).toEqual([{ t: 'ab' }]);
  });

  it('collects quotes from pages', () => {
    const page = firstPage({ title: 'Dune' });
    const box = page.blocks.at(-1)!;
    if (box.kind === 'text') box.runs = [{ t: 'Nice. ' }, { t: 'Fear is', q: true }, { t: ' the mind-killer.', q: true, hl: 'lilac' }, { t: ' Then more.' }];
    expect(quotesOf([page])).toEqual(['Fear is the mind-killer.']);
  });
});

describe('page checking', () => {
  const ok = (v: unknown) => (v instanceof Blob ? v : null);

  it('accepts a fresh first page, with or without a cover', () => {
    const cover = new Blob([new Uint8Array([1])], { type: 'image/jpeg' });
    expect(validatePages([firstPage({ title: 'Dune', creator: 'Frank Herbert', cover })], ok)).toHaveLength(1);
    expect(validatePages(undefined, ok)).toEqual([]);
  });

  it('refuses anything unexpected', () => {
    const page = firstPage({ title: 'Dune' });
    const variants: unknown[] = [
      'nope',
      [{ ...page, extra: 1 }],
      [{ ...page, blocks: [{ ...page.blocks[0], kind: 'iframe' }] }],
      [{ ...page, blocks: [{ ...page.blocks[0], x: Infinity }] }],
      [{ ...page, blocks: [{ ...page.blocks[0], size: 2.5 }] }],
      [{ ...page, strokes: [{ pen: 'ink', size: 3, p: [1, 2, 3] }] }],
      [{ ...page, strokes: [{ pen: 'url(evil)', size: 3, p: [1, 2] }] }],
      Array(61).fill(page),
    ];
    for (const v of variants) expect(validatePages(v, ok)).toBeNull();
  });
});
