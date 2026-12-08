import { describe, expect, it } from 'vitest';
import type { Item } from './model';
import { csvCell, describePreview, previewImport, toCSV, toExport, MAX_IMPORT_BYTES } from './portability';

const NOW = Date.UTC(2026, 11, 7);
const item = (over: Partial<Item> = {}): Item => ({
  id: crypto.randomUUID(), type: 'book', title: 'Dune', status: 'finished',
  dateFinished: '2026-12-01', tags: [], createdAt: NOW - 1000, updatedAt: NOW - 1000, ...over,
});
const file = (items: unknown[], extra: object = {}) => JSON.stringify({ app: 'consumed', schemaVersion: 1, exportedAt: 'x', items, ...extra });

describe('export', () => {
  it('includes the schema version and skips deleted items and covers', () => {
    const out = toExport([item(), item({ title: 'Gone', deletedAt: 1 }), item({ title: 'Pic', cover: new Blob(['x']) })]);
    expect(out.schemaVersion).toBe(1);
    expect(out.items.map((i) => i.title)).toEqual(['Dune', 'Pic']);
    expect(out.items.every((i) => !('cover' in i) && !('deletedAt' in i))).toBe(true);
  });

  it('round-trips through import', () => {
    const items = [item(), item({ title: 'Arrival', type: 'movie', rating: 5, tags: ['sci-fi'] })];
    const p = previewImport(JSON.stringify(toExport(items)), []);
    expect(p.ok && p.fresh.map((i) => i.title)).toEqual(['Dune', 'Arrival']);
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
    expect(lines[0]).toBe('type,title,creator,status,dateFinished,rating,tags,note');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe(`book,'=cmd,,finished,2026-12-01,,"a, b",`);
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
