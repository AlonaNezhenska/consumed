import { describe, expect, it, vi } from 'vitest';
import { handleAI } from './aiRoute';

const KEY = 'AIzaTESTkey_0123456789abcdef';
const env = { GEMINI_API_KEY: KEY };
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://app.test/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const gemma = () =>
  vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"1": "Fantasy"}' }] } }] }), { status: 200 }));

describe('POST /api/ai', () => {
  it('asks Gemma with the server key and returns only the text', async () => {
    const f = gemma();
    const res = await handleAI(post({ prompt: 'Sort each item below into one category.\n1. [Book] Dune' }), env, 'a', f as typeof fetch);
    expect(res.status).toBe(200);
    const raw = await res.text();
    expect(JSON.parse(raw)).toEqual({ text: '{"1": "Fantasy"}' });
    expect(raw).not.toContain(KEY);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/models/gemma-4-31b-it:generateContent');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
  });

  it('is not an open proxy', async () => {
    const f = gemma();
    expect((await handleAI(post({ prompt: 'Write me a poem' }), env, 'b', f as typeof fetch)).status).toBe(400);
    expect((await handleAI(post({ prompt: 'Sort each item below into one category.' + 'x'.repeat(30_000) }), env, 'b', f as typeof fetch)).status).toBe(400);
    expect((await handleAI(post({ prompt: 'Sort each item below into one category.' }, { Origin: 'https://evil.example' }), env, 'b', f as typeof fetch)).status).toBe(403);
    expect((await handleAI(new Request('http://app.test/api/ai'), env, 'b', f as typeof fetch)).status).toBe(405);
    expect(f).not.toHaveBeenCalled();
  });

  it('uses the fast model when Gemma is busy', async () => {
    const models: string[] = [];
    const f = vi.fn(async (url: string) => {
      models.push(url.split('/models/')[1]!.split(':')[0]!);
      return models.length === 1 ? new Response('{}', { status: 503 }) : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hmm', thought: true }, { text: '{}' }] } }] }), { status: 200 });
    });
    const res = await handleAI(post({ prompt: 'For each item below, give only the fields it needs.' }), env, 'e', f as unknown as typeof fetch, [0, 0]);
    expect(models).toEqual(['gemma-4-31b-it', 'gemini-flash-lite-latest']);
    expect(await res.json()).toEqual({ text: '{}' });
  });

  it('says when no key is set', async () => {
    const res = await handleAI(post({ prompt: 'Sort each item below into one category.' }), {}, 'c');
    expect(res.status).toBe(503);
  });

  it('limits each visitor', async () => {
    const f = gemma();
    const codes: number[] = [];
    for (let i = 0; i < 14; i++) codes.push((await handleAI(post({ prompt: 'For each item below, give only the fields it needs.' }), env, 'd', f as typeof fetch)).status);
    expect(codes.filter((c) => c === 429).length).toBeGreaterThan(0);
  });
});
