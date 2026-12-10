import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPrompt, loadAI, parseReply, saveAI, suggestGenres } from './ai';
import type { Item } from './model';

const item = (id: string, title: string, extra: Partial<Item> = {}): Item => ({
  id, type: 'book', title, status: 'finished', dateFinished: '2026-01-01', tags: [], createdAt: 0, updatedAt: 0,
  note: 'private note', rating: 5, ...extra,
});

describe('AI sorting', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  it('is built in by default and ignores bad stored settings', () => {
    expect(loadAI().provider).toBe('app');
    localStorage.setItem('consumed:ai', JSON.stringify({ provider: 'evil', key: '<script>', model: '../x' }));
    expect(loadAI()).toEqual({ provider: 'app', key: '', model: '' });
    localStorage.setItem('consumed:ai', JSON.stringify({ provider: 'off', key: '', model: '' }));
    expect(loadAI().provider).toBe('off');
  });

  it('sends only type, title and creator', () => {
    const p = buildPrompt([item('a', 'Dune', { creator: 'Frank Herbert' })]);
    expect(p).toContain('1. [Book] Dune — Frank Herbert');
    expect(p).not.toContain('private note');
    expect(p).not.toContain('2026');
  });

  it('keeps only valid lines of the reply', () => {
    const reply = 'Sure! ```json\n{"1": "fantasy", "2": "Sci-Fi", "3": "<b>x</b>", "9": "Fantasy", "__proto__": "Horror", "x": "Drama"}\n```';
    const out = parseReply(reply, 3);
    expect([...out]).toEqual([[0, 'Fantasy'], [1, 'Science fiction']]);
    expect(parseReply('no json here', 3).size).toBe(0);
    expect(parseReply('{"1": 5}', 3).size).toBe(0);
  });

  it('calls Google AI Studio with the key in a header, not the URL', async () => {
    saveAI({ provider: 'google', key: 'A'.repeat(39), model: '' });
    const f = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: '{"1": "Fantasy"}' }] } }],
    })));
    const out = await suggestGenres(loadAI(), [item('a', 'The Hobbit')], [], undefined, f as unknown as typeof fetch);
    expect(out.get('a')).toBe('Fantasy');
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemma-3-27b-it:generateContent');
    expect(url).not.toContain('AAAA');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('A'.repeat(39));
    expect(init.credentials).toBe('omit');
  });

  it('gives a calm message when the key is wrong', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 403 }));
    await expect(suggestGenres({ provider: 'google', key: 'B'.repeat(39), model: '' }, [item('a', 'X')], [], undefined, f as unknown as typeof fetch))
      .rejects.toThrow('The API key or model name was not accepted');
  });
});
