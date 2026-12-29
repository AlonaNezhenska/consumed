/**
 * POST /api/ai: asks Gemma with the app's own key (GEMINI_API_KEY in .env or
 * the host's environment). The key never reaches the browser.
 *
 * Not an open Gemma proxy: only this app's own three kinds of question are
 * passed on, only from this app's pages, small, and a few per minute per visitor.
 * A photo goes along only with the question that reads a notebook page.
 */
import { Limiter } from './service';

export const DEFAULT_SERVER_MODEL = 'gemma-4-31b-it';
/** Used when Gemma is busy or slow: same key, answers in seconds. */
export const FALLBACK_MODEL = 'gemini-flash-lite-latest';
const MAX_PROMPT = 24_000;
const READ_START = 'Read the handwriting on this notebook page.';
const ALLOWED_STARTS = ['Sort each item below into one category.', 'For each item below, give only the fields it needs.', READ_START];
/** A photo of a page, as base64: JPEG, PNG or WebP, about 2 MB at most. */
const MAX_IMAGE_CHARS = 2_800_000;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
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

/**
 * On a public address, Gemma answers only people signed in to the app, so
 * nobody else can use up the key. Asked of Supabase each time; when it can't
 * be checked, the answer is no.
 */
async function signedIn(req: Request, env: Record<string, string | undefined>, f: typeof fetch): Promise<boolean> {
  const url = (env.VITE_SUPABASE_URL ?? '').trim();
  const anon = (env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  const token = /^Bearer ([\w.-]{20,4000})$/.exec(req.headers.get('Authorization') ?? '')?.[1];
  if (!token || !anon || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) return false;
  try {
    return (await f(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${token}` } })).ok;
  } catch {
    return false;
  }
}

export async function handleAI(req: Request, env: Record<string, string | undefined>, client: string, f: typeof fetch = fetch, retryWaits: readonly number[] = [0, 3_000], gemmaWaitMs = 40_000): Promise<Response> {
  if (req.method !== 'POST') return reply({ error: 'Not allowed.' }, 405);
  const key = serverAIKey(env);
  if (!key) return reply({ error: 'Gemma isn’t set up on this server.' }, 503);
  // Same site only: a page elsewhere can't spend this app's quota.
  const origin = req.headers.get('Origin');
  if (origin && origin !== new URL(req.url).origin) return reply({ error: 'Not allowed.' }, 403);
  if (!(req.headers.get('Content-Type') ?? '').startsWith('application/json')) return reply({ error: 'Send JSON.' }, 415);
  if (!perClient.take(client)) return reply({ error: 'Too many requests for now. Try again in a minute.' }, 429);

  if (env.REQUIRE_SIGN_IN === '1' && !(await signedIn(req, env, f))) return reply({ error: 'Sign in under Settings → Account to use Gemma here.' }, 401);

  let prompt = '';
  let image: { mime_type: string; data: string } | null = null;
  try {
    const body = (await req.json()) as { prompt?: unknown; image?: unknown };
    prompt = typeof body.prompt === 'string' ? body.prompt : '';
    const im = body.image as { type?: unknown; data?: unknown } | undefined;
    if (im !== undefined) {
      if (typeof im?.type !== 'string' || !IMAGE_TYPES.includes(im.type) || typeof im.data !== 'string' || !im.data || im.data.length > MAX_IMAGE_CHARS || !/^[A-Za-z0-9+/]+=*$/.test(im.data)) {
        return reply({ error: 'That photo can’t be sent.' }, 400);
      }
      image = { mime_type: im.type, data: im.data };
    }
  } catch {
    return reply({ error: 'Send JSON.' }, 400);
  }
  if (!prompt || prompt.length > MAX_PROMPT || !ALLOWED_STARTS.some((s) => prompt.startsWith(s))) return reply({ error: 'Not a question this app asks.' }, 400);
  // A photo only with the question about a photo, and that question only with one.
  if (!!image !== prompt.startsWith(READ_START)) return reply({ error: 'Not a question this app asks.' }, 400);

  const ask = async (model: string, ms: number, thinking: boolean): Promise<{ status: number; text?: string }> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [...(image ? [{ inline_data: image }] : []), { text: prompt }] }],
          generationConfig: { temperature: 0, ...(thinking ? { thinkingConfig: { thinkingLevel: 'minimal' } } : {}) },
        }),
      });
      if (!res.ok) return { status: res.status };
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[] };
      const parts = data?.candidates?.[0]?.content?.parts;
      // Only the answer, not the model's thinking notes.
      const text = Array.isArray(parts) ? parts.map((p) => (typeof p?.text === 'string' && p.thought !== true ? p.text : '')).join('') : '';
      return { status: 200, text };
    } catch {
      return { status: 504 };
    } finally {
      clearTimeout(timer);
    }
  };

  const main = modelOf(env);
  const gemma = main.startsWith('gemma-4');
  let got = await ask(main, gemmaWaitMs, gemma);
  // Gemma busy at Google, or too slow: the same question goes to a fast model instead.
  if (got.status !== 200 && got.status !== 400 && got.status !== 403 && main !== FALLBACK_MODEL) {
    for (const wait of retryWaits) {
      if (got.status === 200) break;
      if (wait) await new Promise((r) => setTimeout(r, wait));
      got = await ask(FALLBACK_MODEL, 60_000, false);
    }
  }
  if (got.status === 200) return reply({ text: (got.text ?? '').slice(0, 200_000) });
  if (got.status === 429) return reply({ error: 'Too many questions to Google for now. Try again in a minute.' }, 429);
  if (got.status === 503 || got.status === 500 || got.status === 504) return reply({ error: 'Google’s AI is very busy right now. Try again in a few minutes.' }, 503);
  return reply({ error: 'The AI had a problem. Try again later.' }, 502);
}
