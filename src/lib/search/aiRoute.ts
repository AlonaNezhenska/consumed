/**
 * POST /api/ai: asks Gemma with the app's own key (GEMINI_API_KEY in .env or
 * the host's environment). The key never reaches the browser.
 *
 * Not an open Gemma proxy: only this app's own two kinds of question are
 * passed on, only from this app's pages, small, and a few per minute per visitor.
 */
import { Limiter } from './service';

export const DEFAULT_SERVER_MODEL = 'gemma-4-31b-it';
const MAX_PROMPT = 24_000;
const ALLOWED_STARTS = ['Sort each item below into one category.', 'For each item below, give only the fields it needs.'];
const perClient = new Limiter(() => 12);

export const serverAIKey = (env: Record<string, string | undefined>) => {
  const k = (env.GEMINI_API_KEY ?? env.GOOGLE_AI_API_KEY ?? '').trim();
  return /^[A-Za-z0-9_.-]{20,200}$/.test(k) ? k : '';
};

const modelOf = (env: Record<string, string | undefined>) => {
  const m = (env.GEMMA_MODEL ?? '').trim();
  return /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(m) ? m : DEFAULT_SERVER_MODEL;
};

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' },
  });

export async function handleAI(req: Request, env: Record<string, string | undefined>, client: string, f: typeof fetch = fetch, retryWaits: readonly number[] = [3_000, 10_000]): Promise<Response> {
  if (req.method !== 'POST') return reply({ error: 'Not allowed.' }, 405);
  const key = serverAIKey(env);
  if (!key) return reply({ error: 'Gemma isn’t set up on this server.' }, 503);
  // Same site only: a page elsewhere can't spend this app's quota.
  const origin = req.headers.get('Origin');
  if (origin && origin !== new URL(req.url).origin) return reply({ error: 'Not allowed.' }, 403);
  if (!(req.headers.get('Content-Type') ?? '').startsWith('application/json')) return reply({ error: 'Send JSON.' }, 415);
  if (!perClient.take(client)) return reply({ error: 'Too many requests for now. Try again in a minute.' }, 429);

  let prompt = '';
  try {
    const body = (await req.json()) as { prompt?: unknown };
    prompt = typeof body.prompt === 'string' ? body.prompt : '';
  } catch {
    return reply({ error: 'Send JSON.' }, 400);
  }
  if (!prompt || prompt.length > MAX_PROMPT || !ALLOWED_STARTS.some((s) => prompt.startsWith(s))) return reply({ error: 'Not a question this app asks.' }, 400);

  const ctrl = new AbortController();
  // Gemma 4 thinks before answering: a batch can take a minute or two.
  const timer = setTimeout(() => ctrl.abort(), 170_000);
  try {
    const call = () =>
      f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelOf(env))}:generateContent`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0 } }),
      });
    // "High demand" (503) spikes are usually brief: try again a couple of times first.
    let res = await call();
    for (const wait of retryWaits) {
      if (res.status !== 503 && res.status !== 500) break;
      await new Promise((r) => setTimeout(r, wait));
      res = await call();
    }
    if (res.status === 503 || res.status === 500) return reply({ error: 'Gemma is very busy at Google right now. Try again in a few minutes.' }, 503);
    if (res.status === 429) return reply({ error: 'Gemma is busy for now. Try again in a minute.' }, 429);
    if (!res.ok) return reply({ error: 'Gemma had a problem. Try again later.' }, 502);
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[] };
    const parts = data?.candidates?.[0]?.content?.parts;
    // Only the answer, not the model's thinking notes.
    const text = Array.isArray(parts) ? parts.map((p) => (typeof p?.text === 'string' && p.thought !== true ? p.text : '')).join('') : '';
    return reply({ text: text.slice(0, 200_000) });
  } catch {
    return reply({ error: 'Couldn’t reach Gemma. Try again later.' }, 502);
  } finally {
    clearTimeout(timer);
  }
}
