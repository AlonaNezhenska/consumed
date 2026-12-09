/**
 * Adding from a link: fan fiction, courses, articles and anything else with a
 * web page. Runs on the server only (other sites don't allow browsers to read
 * their pages), reads one page the user asked for, and keeps only its title,
 * author, summary and picture. No platform is assumed to have an API.
 */
import type { ItemType } from '../../model';
import { count, date, httpsUrl, longText, result, text } from '../clean';
import { SearchError, type Context, type MediaResult } from '../types';

const MAX_BYTES = 1_500_000;
const MAX_IMAGE = 400_000;

/** Sites we know the kind of. Everything else counts as an article. */
const KINDS: [RegExp, ItemType, string][] = [
  [/(^|\.)archiveofourown\.org$/, 'fanfiction', 'Archive of Our Own'],
  [/(^|\.)fanfiction\.net$/, 'fanfiction', 'FanFiction.Net'],
  [/(^|\.)wattpad\.com$/, 'fanfiction', 'Wattpad'],
  [/(^|\.)tumblr\.com$/, 'fanfiction', 'Tumblr'],
  [/(^|\.)coursera\.org$/, 'course', 'Coursera'],
  [/(^|\.)edx\.org$/, 'course', 'edX'],
  [/(^|\.)udemy\.com$/, 'course', 'Udemy'],
  [/(^|\.)khanacademy\.org$/, 'course', 'Khan Academy'],
  [/(^|\.)futurelearn\.com$/, 'course', 'FutureLearn'],
  [/(^|\.)skillshare\.com$/, 'course', 'Skillshare'],
  [/(^|\.)ocw\.mit\.edu$/, 'course', 'MIT OpenCourseWare'],
  [/(^|\.)youtube\.com$|^youtu\.be$/, 'other', 'YouTube'],
];

/** Addresses that point back inside a network are never fetched. */
export function isPublicHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan')) return false;
  if (!h.includes('.') && !h.includes(':')) return false;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
  }
  if (h.includes(':')) {
    if (h === '::1' || h === '::' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith('::ffff:')) return false;
  }
  return true;
}

export function checkLink(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new SearchError("That doesn't look like a link.");
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new SearchError('Only web links can be added.');
  if (u.username || u.password || (u.port && u.port !== '443' && u.port !== '80')) throw new SearchError("That link can't be read.");
  if (!isPublicHost(u.hostname)) throw new SearchError("That link can't be read.");
  if (u.protocol === 'http:') u.protocol = 'https:';
  return u;
}

/** One page, following at most three redirects, each checked again. */
async function fetchPage(start: URL, ctx: Context, accept: string, max: number): Promise<{ url: URL; body: Uint8Array; type: string }> {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    if (ctx.resolveHost && !(await ctx.resolveHost(url.hostname))) throw new SearchError("That link can't be read.");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await ctx.fetch(url.toString(), {
        redirect: 'manual', signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { Accept: accept, 'User-Agent': 'consumed-library/1.0 (personal media log; one page on request)' },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new SearchError("That link can't be read.");
        url = checkLink(new URL(loc, url).toString());
        continue;
      }
      if (!res.ok || !res.body) throw new SearchError(res.status === 403 || res.status === 401 ? "That site doesn't allow reading its pages." : "That page couldn't be read.");
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > max) {
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
      const body = new Uint8Array(Math.min(size, max));
      let o = 0;
      for (const c of chunks) {
        body.set(c.subarray(0, body.length - o), o);
        o += c.length;
        if (o >= body.length) break;
      }
      return { url, body, type: res.headers.get('content-type') ?? '' };
    } catch (e) {
      throw e instanceof SearchError ? e : new SearchError("That page couldn't be read.");
    } finally {
      clearTimeout(timer);
    }
  }
  throw new SearchError('That link redirects too many times.');
}

const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return m ? (m[2] ?? m[3] ?? '') : undefined;
};

/** <meta> values by property or name, first one wins. */
export function readMeta(html: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const key = (attr(m[0], 'property') ?? attr(m[0], 'name') ?? '').toLowerCase();
    const content = attr(m[0], 'content');
    if (key && content !== undefined && !map.has(key)) map.set(key, content);
  }
  return map;
}

const between = (html: string, re: RegExp) => {
  const m = re.exec(html);
  return m ? longText(m[1] ?? '', 2000) : undefined;
};

export function parsePage(html: string, url: URL): MediaResult {
  const meta = readMeta(html);
  const site = KINDS.find(([re]) => re.test(url.hostname));
  const category: ItemType = site?.[1] ?? 'article';
  const ao3 = /archiveofourown\.org$/.test(url.hostname);
  const title =
    (ao3 ? between(html, /<h2 class="title heading">([\s\S]*?)<\/h2>/) : undefined) ??
    text(longText(meta.get('og:title') ?? meta.get('twitter:title') ?? '', 300)) ??
    text(longText(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '', 300)) ??
    url.hostname;
  const creator =
    (ao3 ? between(html, /<a rel="author"[^>]*>([\s\S]*?)<\/a>/) : undefined) ??
    text(longText(meta.get('author') ?? meta.get('article:author') ?? meta.get('twitter:creator') ?? '', 200));
  const description =
    (ao3 ? between(html, /<div class="summary module"[\s\S]*?<blockquote class="userstuff">([\s\S]*?)<\/blockquote>/) : undefined) ??
    longText(meta.get('og:description') ?? meta.get('description') ?? '');
  const words = ao3 ? count((between(html, /<dd class="words">([\d,\s]+)<\/dd>/) ?? '').replace(/\D/g, ''), 50_000_000) : undefined;
  const tags = ao3
    ? [...html.matchAll(/<a class="tag" [^>]*>([^<]{1,60})<\/a>/g)].map((m) => longText(m[1]!, 60)!).filter(Boolean).slice(0, 8)
    : [];
  const fandom = ao3 ? between(html, /<dd class="fandom tags">[\s\S]*?<a class="tag"[^>]*>([\s\S]*?)<\/a>/) : undefined;
  const clean = new URL(url.toString());
  clean.hash = '';
  return result('url', clean.toString().slice(0, 500), {
    category,
    subcategory: fandom ?? site?.[2] ?? text(meta.get('og:site_name')),
    title: title.length > 200 ? `${title.slice(0, 199)}…` : title,
    creator,
    description,
    released: date(meta.get('article:published_time') ?? meta.get('og:published_time') ?? between(html, /<dd class="published">([^<]+)<\/dd>/)),
    words,
    genres: tags,
    publisher: site?.[2] ?? text(meta.get('og:site_name')),
    url: clean.toString(),
    coverUrl: httpsUrl(meta.get('og:image') ? new URL(meta.get('og:image')!, url).toString() : undefined),
    identifiers: { url: clean.toString().slice(0, 500) },
  });
}

const toBase64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Reads the page, and its picture inline so the browser never contacts that site. */
export async function importLink(raw: string, ctx: Context): Promise<MediaResult> {
  const page = await fetchPage(checkLink(raw), ctx, 'text/html,application/xhtml+xml', MAX_BYTES);
  if (!/html|xml/i.test(page.type)) throw new SearchError("That link isn't a web page.");
  const html = new TextDecoder('utf-8', { fatal: false }).decode(page.body);
  const out = parsePage(html, page.url);
  if (out.coverUrl) {
    try {
      const img = await fetchPage(checkLink(out.coverUrl), ctx, 'image/jpeg,image/png,image/webp', MAX_IMAGE);
      const type = /^image\/(jpeg|png|webp)/.exec(img.type)?.[0];
      if (type && img.body.length < MAX_IMAGE) out.coverData = `data:${type};base64,${toBase64(img.body)}`;
    } catch {
      /* no picture */
    }
    delete out.coverUrl;
  }
  return out;
}
