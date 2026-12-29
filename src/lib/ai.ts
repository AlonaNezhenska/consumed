/**
 * Optional AI sorting into categories, with Gemma. OFF by default.
 *
 * Three ways to run it:
 *   - Built into the app (the default): this app's server asks Gemma with
 *     its own key (GEMINI_API_KEY), so there is nothing to set up.
 *   - Google AI Studio (generativelanguage.googleapis.com) with the user's
 *     own API key. Titles, authors and types are sent to Google.
 *   - Ollama on this computer (localhost:11434). Nothing leaves the device.
 *
 * For sorting, only type, title and creator are sent: never notes, quotes, ratings
 * or dates. Reading a notebook photo sends that one photo, when you press Read it
 * (see notebook/ReadPage.svelte). The answer is untrusted: it must be JSON, may only name items
 * that were asked about, and categories are matched to a known list.
 */
import { accessToken } from './cloud/account.svelte';
import { GENRES, canonicalGenre } from './genres';
import type { Item } from './model';
import { TYPE_LABELS } from './model';

export type AIProvider = 'off' | 'app' | 'google' | 'ollama';

export interface AISettings {
  provider: AIProvider;
  /** Google AI Studio key. Stored only in this browser. */
  key: string;
  model: string;
}

const KEY = 'consumed:ai';
export const DEFAULT_MODELS: Record<Exclude<AIProvider, 'off'>, string> = {
  app: 'gemma-4-31b-it',
  google: 'gemma-4-31b-it',
  ollama: 'gemma3',
};
export const OLLAMA_URL = 'http://localhost:11434';
const MODEL_RE = /^[a-z0-9][a-z0-9._:-]{0,79}$/i;
const KEY_RE = /^[A-Za-z0-9_.-]{20,200}$/;
const BATCH = 20;
const TIMEOUT_MS = 180_000;

/** Nothing chosen yet: Gemma built into the app. */
export const blankAI = (): AISettings => ({ provider: 'app', key: '', model: '' });

export function loadAI(): AISettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<AISettings> | null;
    if (!raw || typeof raw !== 'object') return blankAI();
    const provider = raw.provider === 'google' || raw.provider === 'ollama' || raw.provider === 'off' ? raw.provider : 'app';
    return {
      provider,
      key: typeof raw.key === 'string' && KEY_RE.test(raw.key) ? raw.key : '',
      model: typeof raw.model === 'string' && MODEL_RE.test(raw.model) ? raw.model : '',
    };
  } catch {
    return blankAI();
  }
}

export function saveAI(s: AISettings): void {
  try {
    if (s.provider === 'app' && !s.key && !s.model) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

export const isValidKey = (k: string) => KEY_RE.test(k.trim());
export const isValidModel = (m: string) => MODEL_RE.test(m.trim());

export function isReady(s: AISettings): boolean {
  if (s.provider === 'google') return isValidKey(s.key);
  return s.provider === 'ollama' || s.provider === 'app';
}

export class AIError extends Error {}

/** The exact text sent. Kept short and free of anything personal. */
export function buildPrompt(items: Pick<Item, 'type' | 'title' | 'creator'>[], extra: string[] = []): string {
  const list = [...new Set([...GENRES, ...extra])].join(', ');
  const lines = items.map((i, n) => `${n + 1}. [${TYPE_LABELS[i.type]}] ${i.title.slice(0, 200)}${i.creator ? ` — ${i.creator.slice(0, 100)}` : ''}`);
  return [
    'Sort each item below into one category.',
    `Use only these categories: ${list}.`,
    'Reply with JSON only, no other text, mapping each item number to its category, like {"1": "Fantasy", "2": "Documentary"}.',
    'If you do not know an item, leave its number out.',
    '',
    ...lines,
  ].join('\n');
}

/**
 * Reads the model's reply. Returns item index → category for valid lines;
 * everything else (unknown numbers, odd categories, extra text) is dropped.
 */
export function parseReply(text: string, count: number, extra: string[] = []): Map<number, string> {
  const out = new Map<number, string>();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start || end - start > 50_000) return out;
  let data: unknown;
  try {
    data = JSON.parse(text.slice(start, end + 1));
  } catch {
    return out;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return out;
  for (const [k, v] of Object.entries(data)) {
    if (!/^\d{1,4}$/.test(k) || typeof v !== 'string' || v.length > 60) continue;
    const n = Number(k);
    if (n < 1 || n > count) continue;
    const genre = canonicalGenre(v, extra);
    if (genre) out.set(n - 1, genre);
  }
  return out;
}

type Fetch = typeof fetch;

async function post(url: string, body: unknown, headers: Record<string, string>, f: Fetch): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await f(url, {
      method: 'POST',
      signal: ctrl.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    if (res.status === 400 || res.status === 401 || res.status === 403) throw new AIError('The API key or model name was not accepted. Check them in Settings.');
    if (res.status === 404) throw new AIError('That model wasn’t found. Check the model name in Settings.');
    if (res.status === 429) throw new AIError('Too many requests for now. Try again in a minute.');
    if (!res.ok) throw new AIError('The AI service had a problem. Try again later.');
    return await res.json();
  } catch (e) {
    if (e instanceof AIError) throw e;
    throw new AIError("Couldn't reach the AI. Check your connection, or that Ollama is running.");
  } finally {
    clearTimeout(timer);
  }
}

/** A photo sent with a question, as base64. */
export interface AIImage {
  type: string;
  data: string;
}

export async function ask(s: AISettings, prompt: string, f: Fetch = fetch, image?: AIImage): Promise<string> {
  if (s.provider === 'app') {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS + 5_000);
    try {
      const token = await accessToken();
      const res = await f('/api/ai', {
        method: 'POST',
        signal: ctrl.signal,
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(image ? { prompt, image } : { prompt }),
      });
      const data = (await res.json().catch(() => null)) as { text?: unknown; error?: unknown } | null;
      if (res.status === 503 || res.status === 404) throw new AIError('Gemma isn’t built into this copy of the app yet (GEMINI_API_KEY isn’t set on the server). You can use your own key under Settings → AI categories.');
      if (!res.ok) throw new AIError(typeof data?.error === 'string' ? data.error : 'Gemma had a problem. Try again later.');
      return typeof data?.text === 'string' ? data.text : '';
    } catch (e) {
      if (e instanceof AIError) throw e;
      throw new AIError("Couldn't reach Gemma. Check your connection and try again.");
    } finally {
      clearTimeout(timer);
    }
  }
  if (s.provider === 'google') {
    const model = isValidModel(s.model) ? s.model.trim() : DEFAULT_MODELS.google;
    const data = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { contents: [{ role: 'user', parts: [...(image ? [{ inline_data: { mime_type: image.type, data: image.data } }] : []), { text: prompt }] }], generationConfig: { temperature: 0 } },
      { 'x-goog-api-key': s.key.trim() },
      f,
    );
    const parts = (data as { candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[] })?.candidates?.[0]?.content?.parts;
    return Array.isArray(parts) ? parts.map((p) => (typeof p?.text === 'string' && p.thought !== true ? p.text : '')).join('') : '';
  }
  if (s.provider === 'ollama') {
    const model = isValidModel(s.model) ? s.model.trim() : DEFAULT_MODELS.ollama;
    const data = await post(
      `${OLLAMA_URL}/api/chat`,
      { model, stream: false, format: 'json', options: { temperature: 0 }, messages: [{ role: 'user', content: prompt, ...(image ? { images: [image.data] } : {}) }] },
      {},
      f,
    );
    const content = (data as { message?: { content?: unknown } })?.message?.content;
    return typeof content === 'string' ? content : '';
  }
  throw new AIError('AI sorting is off. Turn it on in Settings.');
}

/**
 * Suggests a category for each item, in batches. Returns item id → category.
 * onProgress gets (done, total) after each batch.
 */
export async function suggestGenres(
  s: AISettings,
  items: Item[],
  extra: string[] = [],
  onProgress?: (done: number, total: number) => void,
  f: Fetch = fetch,
): Promise<Map<string, string>> {
  if (!isReady(s)) throw new AIError('Set up AI sorting in Settings first.');
  const out = new Map<string, string>();
  for (let i = 0; i < items.length; i += BATCH) {
    const batch = items.slice(i, i + BATCH);
    const reply = await ask(s, buildPrompt(batch, extra), f);
    for (const [n, genre] of parseReply(reply, batch.length, extra)) out.set(batch[n]!.id, genre);
    onProgress?.(Math.min(i + BATCH, items.length), items.length);
  }
  return out;
}
