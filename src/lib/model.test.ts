import { describe, expect, it } from 'vitest';
import { isValidDate, today, validateItem } from './model';

const NOW = new Date(2026, 11, 7); // 7 Dec 2026, local time

describe('validateItem', () => {
  it('accepts a minimal item and fills defaults', () => {
    const r = validateItem({ type: 'book', title: '  Dune  ' }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toEqual({ type: 'book', title: 'Dune', status: 'finished', dateFinished: '2026-12-07', tags: [] });
  });

  it('requires a title', () => {
    const r = validateItem({ type: 'book', title: '   ' }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toEqual([{ field: 'title', message: 'Add a title.' }]);
  });

  it('rejects titles over 200 characters', () => {
    expect(validateItem({ type: 'book', title: 'x'.repeat(201) }, NOW).ok).toBe(false);
    expect(validateItem({ type: 'book', title: 'x'.repeat(200) }, NOW).ok).toBe(true);
  });

  it('rejects unknown types and statuses (allowlist)', () => {
    expect(validateItem({ type: 'carrier pigeon', title: 'x' }, NOW).ok).toBe(false);
    expect(validateItem({ type: 'book', title: 'x', status: 'done' }, NOW).ok).toBe(false);
  });

  it('never echoes the input in error messages', () => {
    const evil = '<script>alert(1)</script>';
    const r = validateItem({ type: evil, title: 'x', status: evil, dateFinished: evil }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    for (const e of r.errors) expect(e.message).not.toContain('script');
  });

  it('accepts ratings 1-5 only, as whole numbers', () => {
    for (const ok of [1, 5]) expect(validateItem({ type: 'book', title: 'x', rating: ok }, NOW).ok).toBe(true);
    for (const bad of [0, 6, 3.5, '4']) expect(validateItem({ type: 'book', title: 'x', rating: bad }, NOW).ok).toBe(false);
  });

  it('warns but allows a future date', () => {
    const r = validateItem({ type: 'book', title: 'x', dateFinished: '2027-01-01' }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings[0]?.field).toBe('dateFinished');
  });

  it('rejects impossible dates', () => {
    expect(validateItem({ type: 'book', title: 'x', dateFinished: '2026-02-30' }, NOW).ok).toBe(false);
  });

  it('trims tags, drops empties and case-insensitive duplicates', () => {
    const r = validateItem({ type: 'book', title: 'x', tags: [' Sci-fi ', 'sci-fi', '', 'Rome'] }, NOW);
    expect(r.ok && r.value.tags).toEqual(['Sci-fi', 'Rome']);
  });

  it('rejects non-text tags and too many tags', () => {
    expect(validateItem({ type: 'book', title: 'x', tags: [1] }, NOW).ok).toBe(false);
    const many = Array.from({ length: 21 }, (_, i) => `t${i}`);
    expect(validateItem({ type: 'book', title: 'x', tags: many }, NOW).ok).toBe(false);
  });

  it('omits empty optional text', () => {
    const r = validateItem({ type: 'movie', title: 'x', creator: '  ', note: '' }, NOW);
    expect(r.ok && 'creator' in r.value).toBe(false);
  });
});

describe('dates', () => {
  it('formats today as local YYYY-MM-DD', () => expect(today(NOW)).toBe('2026-12-07'));
  it('validates calendar dates', () => {
    expect(isValidDate('2024-02-29')).toBe(true);
    expect(isValidDate('2025-02-29')).toBe(false);
    expect(isValidDate('7/12/2026')).toBe(false);
  });
});

describe('form helpers', async () => {
  const { yesterday, parseTags } = await import('./model');
  it('gives yesterday across a month boundary', () => {
    expect(yesterday(new Date(2026, 11, 1))).toBe('2026-11-30');
  });
  it('parses comma-separated tags', () => {
    expect(parseTags(' sci-fi, Rome ,, ')).toEqual(['sci-fi', 'Rome']);
  });
});
