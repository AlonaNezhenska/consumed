import { describe, expect, it } from 'vitest';
import { blankPage, firstPage, isAllQuote, duplicatePage, isUnused, newImage, newSticker, newText, pageText, facing, placeCropped, quarterTurn, textAt, turnedPhoto, mark, normalize, parseRead, photoPage, quotesOf, textPages, validatePages, type Run } from './page';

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

describe('pages from photos of a paper notebook', () => {
  it('a photo page is the photo edge to edge, under anything written on it, and stores like any page', () => {
    const p = photoPage(new Blob(['x'], { type: 'image/jpeg' }));
    expect(p.blocks).toEqual([expect.objectContaining({ kind: 'image', x: 0, y: 0, w: 100, r: 0, z: 0, frame: 'plain' })]);
    expect(validatePages([p], (v) => (v instanceof Blob ? v : null))).toHaveLength(1);
  });

  it('knows a page nothing has been put on yet', () => {
    const item = { title: 'Dune', creator: 'Frank Herbert', cover: new Blob(['x'], { type: 'image/jpeg' }) };
    expect(isUnused(blankPage(), item)).toBe(true);
    const first = firstPage(item);
    expect(isUnused(first, item)).toBe(true);
    expect(isUnused({ ...first, blocks: first.blocks.slice(1) }, item)).toBe(true);
    expect(isUnused({ ...first, blocks: first.blocks.map((b) => ({ ...b, x: b.x + 5, ...(b.kind === 'text' ? { runs: [{ t: 'Mine' }] } : {}) })) }, item)).toBe(false);
    expect(isUnused({ ...first, blocks: [...first.blocks, newSticker('★')] }, item)).toBe(false);
    expect(isUnused(photoPage(new Blob(['y'])), item)).toBe(false);
    expect(isUnused({ ...blankPage(), strokes: [{}] as never }, item)).toBe(false);
  });

  it('a photo taller than the page is narrowed and centred, so its bottom is not cut off', () => {
    const at = (tall: number) => photoPage(new Blob(['x'], { type: 'image/jpeg' }), tall).blocks[0]!;
    expect(at(8 / 3)).toMatchObject({ x: 25, y: 0, w: 50 });
    expect(at(0.5)).toMatchObject({ x: 0, w: 100 });
  });

  it('reads only pieces of plain text from the answer', () => {
    const answer = 'Sure!\n{"pieces": [{"kind": "heading", "text": "  Глава 3 "}, {"kind": "list", "text": "a\\r\\nb"}, {"kind": "quote", "text": "«Fear\\tis»"}, {"text": 5}, {"kind": "text", "text": ""}]}';
    expect(parseRead(answer)).toEqual([{ kind: 'heading', text: 'Глава 3' }, { kind: 'text', text: 'a\nb' }, { kind: 'quote', text: 'Fear is' }]);
    expect(parseRead('no json')).toEqual([]);
    expect(parseRead('{"pieces": "x"}')).toEqual([]);
  });

  it('takes a sentence for text and a piece in quotation marks for a quote', () => {
    const read = (kind: string, text: string) => parseRead(JSON.stringify({ pieces: [{ kind, text }] }))[0];
    expect(read('heading', 'word '.repeat(15).trim())?.kind).toBe('text');
    expect(read('heading', 'Chapter one')?.kind).toBe('heading');
    expect(read('text', '"We want to be happy."')).toEqual({ kind: 'quote', text: 'We want to be happy.' });
    expect(read('text', '"Yes" and "no"')).toEqual({ kind: 'text', text: '"Yes" and "no"' });
  });

  it('leaves room for a heading that wraps between long words', () => {
    const [h, t] = textPages([{ kind: 'heading', text: 'Extraordinarily complicated circumstances' }, { kind: 'text', text: 'After' }])[0]!.blocks;
    expect(t!.y - h!.y).toBeGreaterThanOrEqual(3 * 6.5);
  });

  it('lays the text out top to bottom, going on to more pages when it is long', () => {
    const one = textPages([{ kind: 'heading', text: 'Notes' }, { kind: 'quote', text: 'A line.' }]);
    expect(one).toHaveLength(1);
    const [h, q] = one[0]!.blocks as Extract<(typeof one)[0]['blocks'][0], { kind: 'text' }>[];
    expect([h!.font, h!.size, q!.runs]).toEqual(['script', 4, [{ t: 'A line.', q: true }]]);
    expect(q!.y).toBeGreaterThan(h!.y);
    const long = textPages(Array.from({ length: 12 }, () => ({ kind: 'text' as const, text: 'word '.repeat(80) })));
    expect(long.length).toBeGreaterThan(1);
    for (const p of long) for (const b of p.blocks) expect(b.y).toBeLessThan(96);
    expect(validatePages(long, () => null)).toHaveLength(long.length);
  });
});

describe('page tools', () => {
  it('duplicates a page with new ids and nothing shared', () => {
    const p = { ...blankPage('grid', '#ffffff'), blocks: [newText({ runs: [{ t: 'Hi' }] })] };
    const d = duplicatePage(p);
    expect(d.id).not.toBe(p.id);
    expect(d.blocks[0]!.id).not.toBe(p.blocks[0]!.id);
    expect([d.paper, d.bg, pageText(d)]).toEqual(['grid', '#ffffff', 'Hi']);
    (d.blocks[0] as { runs: Run[] }).runs[0]!.t = 'Changed';
    expect(pageText(p)).toBe('Hi');
  });

  it('starts writing where the page was tapped, always inside it', () => {
    expect(textAt(20, 50, 3)).toMatchObject({ x: 20, y: 47.5, w: 76, z: 3 });
    const corner = textAt(99, 99, 1, { font: 'serif' });
    expect(corner.x + corner.w).toBeLessThanOrEqual(96);
    expect([corner.y, corner.font]).toEqual([93, 'serif']);
  });

  it('keeps a cropped photo where it was, and a full page full', () => {
    const image = new Blob(['x'], { type: 'image/jpeg' });
    const small = newImage(image, { x: 10, y: 10, w: 40, frame: 'tape' });
    expect(placeCropped(small, image, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, 1)).toMatchObject({ x: 30, y: 25, w: 20 });
    const full = photoPage(image, 4 / 3).blocks[0] as typeof small;
    expect(placeCropped(full, image, { x: 0.1, y: 0.1, w: 0.75, h: 0.75 }, 4 / 3)).toMatchObject({ x: 0, y: 0, w: 100 });
  });

  it('turns a photo a quarter around its middle, and a full page to fit', () => {
    const image = new Blob(['x'], { type: 'image/jpeg' });
    // 40 wide and 60 high (in % of the page) becomes 80 wide and 30 high, with the same middle.
    expect(quarterTurn({ x: 30, y: 20, w: 40 }, 2)).toEqual({ x: 10, y: 35, w: 80 });
    expect(quarterTurn(quarterTurn({ x: 30, y: 20, w: 40 }, 2), 0.5)).toEqual({ x: 30, y: 20, w: 40 });
    const full = { ...(photoPage(image, 4 / 3).blocks[0] as ReturnType<typeof newImage>), r: -45 };
    expect(turnedPhoto(full, image, 3, 4 / 3)).toMatchObject({ x: 0, y: 0, w: 100, r: 0 });
  });

  it('puts the halves of a photo on facing pages, meeting at the fold', () => {
    const half = (tall: number) => ({ image: new Blob(['x'], { type: 'image/jpeg' }), tall });
    const [l, r] = facing(half(1.5), half(2));
    expect(l.x + l.w).toBeCloseTo(100);
    expect(r.x).toBe(0);
    expect(l.w * 1.5).toBeCloseTo(r.w * 2); // the same height
    const [wide] = facing(half(1), half(1.2)); // wider than a page: smaller, and in the middle
    expect(wide).toMatchObject({ x: 0, w: 100, y: 12.5 });
  });
});
