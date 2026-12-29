import { describe, expect, it } from 'vitest';
import type { Item } from './model';
import { csvCell, dataUrlToBlob, describePreview, previewImport, toCSV, toExport, toExportWithCovers, MAX_IMPORT_BYTES } from './portability';

const NOW = Date.UTC(2026, 11, 7);
const item = (over: Partial<Item> = {}): Item => ({
  id: crypto.randomUUID(), type: 'book', title: 'Dune', status: 'finished',
  dateFinished: '2026-12-01', tags: [], createdAt: NOW - 1000, updatedAt: NOW - 1000, ...over,
});
const file = (items: unknown[], extra: object = {}) => JSON.stringify({ app: 'consumed', schemaVersion: 1, exportedAt: 'x', items, ...extra });

describe('export', () => {
  it('includes the schema version and skips deleted items and covers', () => {
    const out = toExport([item(), item({ title: 'Gone', deletedAt: 1 }), item({ title: 'Pic', cover: new Blob(['x']) })]);
    expect(out.schemaVersion).toBe(4);
    expect(out.items.map((i) => i.title)).toEqual(['Dune', 'Pic']);
    expect(out.items.every((i) => !('cover' in i) && !('deletedAt' in i))).toBe(true);
  });

  it('round-trips through import', () => {
    const items = [item(), item({ title: 'Arrival', type: 'movie', rating: 5, tags: ['sci-fi'] })];
    const p = previewImport(JSON.stringify(toExport(items)), []);
    expect(p.ok && p.fresh.map((i) => i.title)).toEqual(['Dune', 'Arrival']);
  });
});

describe('full backup', () => {
  const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type: 'image/jpeg' });
  const notebook = [{
    id: crypto.randomUUID(), paper: 'grid' as const, strokes: [{ pen: 'red' as const, size: 4, p: [10, 20, 30, 40] }],
    blocks: [
      { id: crypto.randomUUID(), kind: 'text' as const, x: 5, y: 5, w: 80, r: 0, z: 1, font: 'script' as const, size: 4, pen: 'ink' as const, runs: [{ t: 'Fear is ', hl: 'mint' as const }, { t: 'the mind-killer.', q: true as const }] },
      { id: crypto.randomUUID(), kind: 'image' as const, x: 40, y: 30, w: 40, r: 3, z: 2, frame: 'polaroid' as const, image: jpeg },
      { id: crypto.randomUUID(), kind: 'sticker' as const, x: 70, y: 70, w: 10, r: -8, z: 3, s: '★' },
    ],
  }];

  it('keeps covers, notes, quotes and lengths through export and import', async () => {
    const items = [item({ cover: jpeg, notebook, genre: 'Science fiction', pages: 412, audiobook: true })];
    const text = JSON.stringify(await toExportWithCovers(items));
    const p = previewImport(text, [], NOW);
    if (!p.ok) throw new Error('import failed');
    const got = p.fresh[0]!;
    const { blocks, ...rest } = got.notebook![0]!;
    expect(rest).toEqual({ id: notebook[0]!.id, paper: 'grid', strokes: notebook[0]!.strokes });
    expect(blocks[0]).toEqual(notebook[0]!.blocks[0]);
    expect(blocks[2]).toEqual(notebook[0]!.blocks[2]);
    const img = blocks[1]!;
    expect(img.kind === 'image' && img.image.type).toBe('image/jpeg');
    expect(got).toMatchObject({ genre: 'Science fiction', pages: 412, audiobook: true });
    expect(got.cover?.type).toBe('image/jpeg');
    expect(new Uint8Array(await got.cover!.arrayBuffer())).toEqual(new Uint8Array(await jpeg.arrayBuffer()));
  });

  it('skips items with a bad cover or notebook', () => {
    const base = { id: crypto.randomUUID(), type: 'book', title: 'A', status: 'finished', dateFinished: '2026-01-01', tags: [] };
    const bad = [
      { ...base, cover: 'data:text/html;base64,PHNjcmlwdD4=' },
      { ...base, cover: 'javascript:alert(1)' },
      { ...base, notebook: [{ id: 'x', paper: 'grid', blocks: [], strokes: [] }] },
      { ...base, notebook: [{ ...notebook[0], paper: 'html' }] },
      { ...base, notebook: [{ ...notebook[0], blocks: [{ ...notebook[0]!.blocks[0], runs: [{ t: 'x', hl: 'red; background:url(x)' }] }] }] },
      { ...base, notebook: [{ ...notebook[0], blocks: [{ ...notebook[0]!.blocks[1], image: 'data:text/html;base64,PGI+' }] }] },
      { ...base, notebook: [{ ...notebook[0], blocks: [{ ...notebook[0]!.blocks[2], s: '<img src=x>' }] }] },
      { ...base, notebook: [{ ...notebook[0], blocks: [{ ...notebook[0]!.blocks[0], onclick: 'x' }] }] },
    ];
    for (const b of bad) {
      const p = previewImport(file([b]), [], NOW);
      expect(p.ok && p.invalid).toBe(1);
    }
    expect(dataUrlToBlob('data:image/png;base64,' + 'A'.repeat(4_000_000))).toBeNull();
  });

  it('drops length fields that do not fit the type', () => {
    const p = previewImport(file([{ id: crypto.randomUUID(), type: 'movie', title: 'M', status: 'finished', dateFinished: '2026-01-01', tags: [], pages: 300, minutes: 120, audiobook: true }]), [], NOW);
    expect(p.ok && p.fresh[0]).toMatchObject({ minutes: 120 });
    expect(p.ok && 'pages' in p.fresh[0]!).toBe(false);
    expect(p.ok && 'audiobook' in p.fresh[0]!).toBe(false);
  });
});

describe('CSV', () => {
  it('defuses formulas and quotes properly', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('a, b')).toBe('"a, b"');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(4)).toBe('4');
  });

  it('writes a header and one row per active item', () => {
    const csv = toCSV([item({ title: '=cmd', tags: ['a', 'b'] }), item({ deletedAt: 1 })]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).trimEnd().split(String.fromCharCode(13, 10));
    expect(lines[0]).toBe('type,title,creator,status,dateFinished,rating,genre,tags,audiobook,animated,pages,words,minutes,episodes,note,collection');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe(`book,'=cmd,,finished,2026-12-01,,,"a, b",,,,,,,,`);
  });
});

describe('import (untrusted file)', () => {
  it('refuses things that are not an export', () => {
    for (const bad of ['', 'not json', '[]', 'null', '{"app":"other","items":[]}', '{"app":"consumed"}']) {
      const p = previewImport(bad, []);
      expect(p.ok).toBe(false);
    }
    expect(previewImport(file([], { schemaVersion: 99 }), []).ok).toBe(false);
    expect(previewImport('x'.repeat(MAX_IMPORT_BYTES + 1), []).ok).toBe(false);
  });

  it('never echoes file content in messages', () => {
    const p = previewImport('{"app":"<img src=x onerror=alert(1)>"}', []);
    expect(p.ok === false && p.message).not.toContain('<img');
  });

  it('counts new, duplicate and invalid items', () => {
    const existing = [item({ title: 'Dune' })];
    const p = previewImport(file([
      { type: 'book', title: 'dune', dateFinished: '2026-12-01', status: 'finished', tags: [] },     // duplicate (same book, same day)
      { id: existing[0]!.id, type: 'movie', title: 'Other', dateFinished: '2026-01-01', status: 'finished', tags: [] }, // duplicate id
      { type: 'movie', title: 'Arrival', dateFinished: '2026-01-01', status: 'finished', tags: [] },  // new
      { type: 'movie', title: 'Arrival', dateFinished: '2026-01-01', status: 'finished', tags: [] },  // duplicate within the file
      { type: 'spaceship', title: 'X', dateFinished: '2026-01-01', status: 'finished', tags: [] },    // invalid type
    ]), existing, NOW);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.fresh.map((i) => i.title)).toEqual(['Arrival']);
    expect(p.duplicates).toBe(3);
    expect(p.invalid).toBe(1);
    expect(describePreview(p)).toBe("1 new, 3 already in your library, 1 couldn't be read (skipped)");
  });

  it('rejects a malicious file item by item', () => {
    const base = { type: 'book', status: 'finished', dateFinished: '2026-01-01', tags: [] };
    const text = '{"app":"consumed","schemaVersion":1,"items":[' + [
      JSON.stringify({ ...base, title: 'Unknown field', cover: 'https://evil.example/track.png' }),
      JSON.stringify({ ...base, title: 'Deleted flag', deletedAt: 1 }),
      `{"type":"book","title":"Proto","status":"finished","dateFinished":"2026-01-01","tags":[],"__proto__":{"admin":true}}`,
      JSON.stringify({ ...base, title: 'x'.repeat(201) }),
      JSON.stringify({ ...base, title: 'Bad rating', rating: 6 }),
      JSON.stringify({ ...base, title: 'Bad tags', tags: [{ $gt: '' }] }),
      JSON.stringify({ ...base, title: 'Bad time', createdAt: 'yesterday' }),
      JSON.stringify({ ...base, title: 'Future time', createdAt: 9e15 }),
      JSON.stringify({ ...base, title: 'No date', dateFinished: undefined }),
      '"just a string"',
      '[1,2]',
      JSON.stringify({ ...base, title: '<script>alert(1)</script>' }), // valid: stored as text, rendered as text
    ].join(',') + ']}';
    const p = previewImport(text, [], NOW);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.invalid).toBe(11);
    expect(p.fresh.map((i) => i.title)).toEqual(['<script>alert(1)</script>']);
    expect(({} as Record<string, unknown>).admin).toBeUndefined();
  });

  it('gives items without a valid id a new one', () => {
    const p = previewImport(file([{ id: '../../etc', type: 'book', title: 'A', status: 'finished', dateFinished: '2026-01-01', tags: [] }]), [], NOW);
    expect(p.ok && p.fresh[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('import fills empty details on things already here', () => {
  it('fills only what is empty, and never overwrites', async () => {
    const { previewImport } = await import('./portability');
    const mine = {
      id: '11111111-1111-4111-8111-111111111111', type: 'fanfiction', title: 'Riot', status: 'finished', dateFinished: '2026-12-10',
      tags: [], createdAt: 1, updatedAt: 1, genre: 'Romance',
    } as unknown as Parameters<typeof previewImport>[1][number];
    const file = JSON.stringify({ app: 'consumed', schemaVersion: 1, exportedAt: '2026-12-10', items: [
      { id: mine.id, type: 'fanfiction', title: 'Riot', status: 'finished', dateFinished: '2026-12-10', tags: [], genre: 'Drama', words: 12000, creator: 'someone' },
    ] });
    const p = previewImport(file, [mine]);
    expect(p.ok && p.fresh.length).toBe(0);
    expect(p.ok && p.fills).toEqual([{ id: mine.id, patch: { words: 12000, creator: 'someone' } }]);
  });

  it('brings in a notebook and collections for something here under another id', async () => {
    const { previewImport } = await import('./portability');
    const mine = {
      id: '11111111-1111-4111-8111-111111111111', type: 'book', title: 'Dune', status: 'finished', dateFinished: '2026-12-10', tags: [], createdAt: 1, updatedAt: 1,
    } as unknown as Parameters<typeof previewImport>[1][number];
    const theirs = '22222222-2222-4222-8222-222222222222';
    const other = '33333333-3333-4333-8333-333333333333';
    const page = { id: '44444444-4444-4444-8444-444444444444', paper: 'dots', blocks: [], strokes: [] };
    const file = JSON.stringify({ app: 'consumed', schemaVersion: 1, exportedAt: '2026-12-10', items: [
      { id: theirs, type: 'book', title: 'Dune', status: 'finished', dateFinished: '2026-12-10', tags: [], notebook: [page] },
      { id: other, type: 'book', title: 'Dune Messiah', status: 'finished', dateFinished: '2026-12-11', tags: [] },
    ], groups: [{ id: '55555555-5555-4555-8555-555555555555', name: 'Sand', itemIds: [theirs, other], createdAt: 1, updatedAt: 1 }] });
    const p = previewImport(file, [mine]);
    expect(p.ok && p.fills).toEqual([{ id: mine.id, patch: { notebook: [page] } }]);
    expect(p.ok && p.groups.map((g) => g.itemIds)).toEqual([[mine.id, other]]);
    // One you already have is left alone.
    const kept = previewImport(file, [{ ...mine, notebook: [{ ...page, paper: 'grid' }] } as typeof mine]);
    expect(kept.ok && kept.fills).toEqual([]);
  });
});
