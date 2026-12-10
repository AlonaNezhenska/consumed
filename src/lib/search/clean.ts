/**
 * Every response from another site is untrusted. These helpers keep only
 * values of the expected type and size; anything else becomes undefined.
 */
import { SearchError, type Context, type MediaResult, type ProviderId } from './types';

export const TIMEOUT_MS = 8000;

/** Browsers send their own; on the server, sources like Wikimedia ask for a name that says what's calling. */
const SERVER = typeof window === 'undefined';
export const USER_AGENT = 'consumed/1.0 (self-hosted personal media library; search on request)';

export const text = (v: unknown, max = 200): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/\s+/g, ' ').trim();
  return t && t.length <= max ? t : undefined;
};

/** Like text(), but cuts long text instead of dropping it. */
export const longText = (v: unknown, max = 2000): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = stripTags(v).replace(/\s+/g, ' ').trim();
  if (!t) return undefined;
  return t.length <= max ? t : `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

/** Descriptions sometimes arrive as HTML or JATS XML: keep the words only. */
export function stripTags(s: string): string {
  return s
    .replace(/<(br|\/p|\/div|\/li)\b[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d{1,6}|#x[0-9a-f]{1,6}|[a-z]{2,6});/gi, (m, e: string) => {
      if (ENTITIES[e.toLowerCase()]) return ENTITIES[e.toLowerCase()]!;
      const code = e.startsWith('#x') || e.startsWith('#X') ? parseInt(e.slice(2), 16) : e.startsWith('#') ? Number(e.slice(1)) : NaN;
      return Number.isFinite(code) && code > 31 && code < 0x110000 ? String.fromCodePoint(code) : m;
    });
}

export const count = (v: unknown, max: number): number | undefined => {
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= max ? n : undefined;
};

/** Dates in any of the usual shapes → YYYY, YYYY-MM or YYYY-MM-DD. */
export function date(v: unknown): string | undefined {
  if (typeof v === 'number' && Number.isInteger(v)) {
    // A year, or seconds since 1970 (IGDB).
    if (v >= 1000 && v <= 2100) return String(v);
    if (v > 100_000_000) return new Date(v * 1000).toISOString().slice(0, 10);
    return undefined;
  }
  if (Array.isArray(v)) {
    // Crossref [[2017, 6, 12]]
    const parts = (Array.isArray(v[0]) ? v[0] : v).filter((n: unknown) => typeof n === 'number') as number[];
    if (!parts.length) return undefined;
    return date(parts.map((n, i) => (i ? String(n).padStart(2, '0') : String(n))).join('-'));
  }
  if (typeof v !== 'string') return undefined;
  const m = /^\+?(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(v.trim());
  if (!m) {
    const y = /\b(1[0-9]{3}|20[0-9]{2}|2100)\b/.exec(v);
    return y ? y[1] : undefined;
  }
  const y = Number(m[1]);
  if (y < 1000 || y > 2100) return undefined;
  if (!m[2] || m[2] === '00') return m[1];
  if (!m[3] || m[3] === '00') return `${m[1]}-${m[2]}`;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export const yearOf = (released?: string): number | undefined => (released ? Number(released.slice(0, 4)) : undefined);

export function strings(v: unknown, max = 8, len = 80): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    const t = text(x, len);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** Only https URLs without passwords are kept. */
export function httpsUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 1000) return undefined;
  try {
    const u = new URL(v.startsWith('http://') ? `https://${v.slice(7)}` : v);
    return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

export const ISBN = /^(97[89])?\d{9}[\dX]$/;
export function isbnOf(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/[\s-]/g, '').toUpperCase();
  return ISBN.test(s) ? s : undefined;
}

export const DOI = /^10\.\d{4,9}\/\S{1,200}$/;
export function doiOf(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:/i, '');
  return DOI.test(s) ? s.toLowerCase() : undefined;
}

export const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Builds a result, leaving out empty fields. */
export function result(provider: ProviderId, providerId: string, fields: Omit<MediaResult, 'key' | 'provider' | 'providerId'>): MediaResult {
  const out: MediaResult = { key: `${provider}:${providerId}`, provider, providerId, category: fields.category, title: fields.title };
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    if (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0) continue;
    (out as unknown as Record<string, unknown>)[k] = v;
  }
  return out;
}

export interface GetOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  /** Some APIs answer JSON with another content type (iTunes). */
  anyType?: boolean;
}

/** At most this many requests at once to one site, so bursts don't trip its limits. */
const PER_HOST: Record<string, number> = { 'www.wikidata.org': SERVER ? 1 : 2, 'itunes.apple.com': 2 };
/** And a short pause between them (Wikimedia asks automated clients to go slowly). */
const GAP_MS: Record<string, number> = { 'www.wikidata.org': SERVER ? 250 : 0 };
const last = new Map<string, number>();
const running = new Map<string, number>();
const waiting = new Map<string, (() => void)[]>();

async function slot(host: string): Promise<() => void> {
  const max = PER_HOST[host] ?? 6;
  if ((running.get(host) ?? 0) >= max) await new Promise<void>((r) => waiting.set(host, [...(waiting.get(host) ?? []), r]));
  running.set(host, (running.get(host) ?? 0) + 1);
  const gap = GAP_MS[host] ?? 0;
  const wait = (last.get(host) ?? 0) + gap - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last.set(host, Date.now());
  return () => {
    running.set(host, (running.get(host) ?? 1) - 1);
    const next = waiting.get(host)?.shift();
    next?.();
  };
}

/** Fetches JSON with a time limit, no cookies, no referrer, and one polite retry when asked to slow down. */
export async function getJSON(url: string, ctx: Context, opts: GetOptions = {}, retry = true): Promise<unknown> {
  const release = await slot(new URL(url).hostname);
  try {
    return await getOnce(url, ctx, opts, retry);
  } finally {
    release();
  }
}

async function getOnce(url: string, ctx: Context, opts: GetOptions, retry: boolean): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const stop = () => ctrl.abort();
  ctx.signal?.addEventListener('abort', stop);
  try {
    const res = await ctx.fetch(url, {
      method: opts.method ?? 'GET',
      signal: ctrl.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json', ...(SERVER ? { 'User-Agent': USER_AGENT } : {}), ...opts.headers },
      ...(opts.body ? { body: opts.body } : {}),
    });
    if (res.status === 429 && retry && !ctx.signal?.aborted) {
      clearTimeout(timer);
      const wait = Math.min(SERVER ? 12 : 3, Math.max(1, Number(res.headers?.get?.('Retry-After')) || 1.5));
      await new Promise((r) => setTimeout(r, wait * 1000));
      return await getOnce(url, ctx, opts, false);
    }
    if (!res.ok) throw new SearchError(`status ${res.status}`);
    const body = await res.text();
    if (body.length > 3_000_000) throw new SearchError('too big');
    return JSON.parse(body) as unknown;
  } catch (e) {
    throw e instanceof SearchError ? e : new SearchError('unavailable');
  } finally {
    clearTimeout(timer);
    ctx.signal?.removeEventListener('abort', stop);
  }
}
