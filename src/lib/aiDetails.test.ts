import { describe, expect, it } from 'vitest';
import { buildDetailsPrompt, missingFields, parseDetailsReply, suggestDetails } from './aiDetails';
import type { Item } from './model';

const item = (over: Partial<Item>): Item =>
  ({ id: crypto.randomUUID(), type: 'book', title: 'T', status: 'finished', dateFinished: '2026-01-01', createdAt: 1, updatedAt: 1, ...over }) as Item;

describe('what the AI is asked for', () => {
  it('asks only for what is missing and fits the type', () => {
    expect(missingFields(item({ type: 'book' }))).toEqual(['genre', 'pages', 'words']);
    expect(missingFields(item({ type: 'book', genre: 'Fantasy', pages: 300 }))).toEqual(['words']);
    expect(missingFields(item({ type: 'movie', genre: 'Drama' }))).toEqual(['minutes']);
    expect(missingFields(item({ type: 'series', genre: 'Comedy' }))).toEqual(['episodes', 'minutes']);
    // Not finished: episodes watched isn't the whole count, so it isn't asked.
    expect(missingFields(item({ type: 'series', genre: 'Comedy', status: 'want' }))).toEqual(['minutes']);
    expect(missingFields(item({ type: 'game', genre: 'Action' }))).toEqual([]);
  });

  it('sends titles, types, creators and the fields needed, nothing personal', () => {
    const p = buildDetailsPrompt([{ item: item({ title: 'Dune', creator: 'Frank Herbert', notes: 'my secret note' } as Partial<Item>), fields: ['pages'] }]);
    expect(p).toContain('1. [Book] Dune — Frank Herbert | needs: pages');
    expect(p).not.toContain('secret');
  });
});

describe('reading the answers', () => {
  const batch = [
    { item: item({ type: 'book' }), fields: ['genre', 'pages', 'words'] as const },
    { item: item({ type: 'series' }), fields: ['episodes', 'minutes'] as const },
    { item: item({ type: 'movie' }), fields: ['minutes'] as const },
  ].map((b) => ({ ...b, fields: [...b.fields] }));

  it('keeps valid values, drops nonsense and fields that were not asked for', () => {
    const reply = 'Sure! {"1": {"genre": "sci-fi", "pages": "412", "words": 9999999999, "minutes": 50}, "2": {"episodes": 10, "minutes": 22.4}, "3": {"minutes": 4000}, "9": {"pages": 3}}';
    const got = parseDetailsReply(reply, batch);
    expect(got.get(0)).toEqual({ genre: 'Science fiction', pages: 412 });
    expect(got.get(1)).toEqual({ episodes: 10, minutes: 22 });
    expect(got.has(2)).toBe(false);
    expect(got.size).toBe(2);
  });

  it('survives replies that are not JSON at all', () => {
    expect(parseDetailsReply('I am not sure.', batch).size).toBe(0);
  });

  it('returns suggestions without saving anything', async () => {
    const fake = (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"1": {"minutes": 11, "episodes": 26}}' }] } }] }), { status: 200 })) as typeof fetch;
    const s = { provider: 'google' as const, key: 'k'.repeat(30), model: '' };
    const show = item({ type: 'series', genre: 'Comedy', title: 'Adventure Time: Season 1' });
    const out = await suggestDetails(s, [show], [], undefined, undefined, fake);
    expect(out).toEqual([{ item: show, values: { minutes: 11, episodes: 26 } }]);
    expect(show.minutes).toBeUndefined();
  });
});
