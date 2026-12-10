/**
 * The search service's HTTP side. Plain web Request → Response, so the same
 * code runs in the Vite dev and preview servers (vite.config.ts), as a
 * Cloudflare Pages Function (functions/api/[[path]].ts), or in any server
 * that speaks fetch. API keys stay here, in env; they never reach the browser.
 *
 *   GET /api/search?q=…&type=…        one list from every fitting source
 *   GET /api/details?provider=…&id=…  full details and related titles
 *   GET /api/link?u=…                 title, author and summary from a page
 *   GET /api/image?u=…                a cover, from allowlisted image hosts only
 *   GET /api/sources                  which sources are switched on
 *   POST /api/ai                      asks Gemma with the app's key (see aiRoute.ts)
 */
import { PROVIDER_IDS, SearchError, type Context, type MediaResult, type ProviderId } from './types';
import { Limiter, PROVIDERS, available, cleanQuery, details, search } from './service';
import { importLink, isPublicHost } from './providers/url';
import { ITEM_TYPES, type ItemType } from '../model';
import { DEFAULT_SERVER_MODEL, handleAI, serverAIKey } from './aiRoute';

/** Image hosts covers may come from. */
export const IMAGE_HOSTS: readonly RegExp[] = [
  /^covers\.openlibrary\.org$/,
  /^([a-z0-9-]+\.)*archive\.org$/,
  /^image\.tmdb\.org$/,
  /^books\.google\.com$/,
  /^books\.googleusercontent\.com$/,
  /^[a-z0-9-]+\.mzstatic\.com$/,
  /^images\.igdb\.com$/,
  /^([a-z0-9-]+\.)*listennotes\.com$/,
];

export const isImageHost = (raw: string): boolean => {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password && IMAGE_HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
};

/** Each visitor gets a fair share, so one can't use up the sources' limits for everyone. */
const perClient = new Limiter(() => 90);

const json = (body: unknown, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });

const fail = (message: string, status = 400) => json({ error: message }, status);

export interface ApiOptions {
  env: Record<string, string | undefined>;
  fetch?: typeof fetch;
  /** Who's asking (an IP address), for the per-visitor limit. */
  client?: string;
  resolveHost?: (host: string) => Promise<boolean>;
}

export async function handleApi(req: Request, opts: ApiOptions): Promise<Response> {
  const url = new URL(req.url);
  if (url.pathname.replace(/\/$/, '') === '/api/ai') return handleAI(req, opts.env, opts.client ?? 'anyone', opts.fetch ?? fetch);
  if (req.method !== 'GET') return fail('Not allowed.', 405);
  if (!perClient.take(opts.client ?? 'anyone')) return fail('Too many searches at once. Try again in a minute.', 429);
  const ctx: Context = {
    fetch: opts.fetch ?? fetch,
    env: opts.env,
    signal: req.signal,
    ...(opts.resolveHost ? { resolveHost: opts.resolveHost } : {}),
  };
  const route = url.pathname.replace(/^\/api\//, '').replace(/\/$/, '');
  const p = url.searchParams;
  try {
    switch (route) {
      case 'sources':
        return json({
          sources: PROVIDERS.filter((x) => available(x, ctx, 'server')).map((x) => ({ id: x.id, name: x.name, attribution: x.attribution, categories: x.categories })),
          // Which sources wait for a key: names only, never the keys themselves.
          waiting: PROVIDERS.filter((x) => x.needs?.length && !available(x, ctx, 'server')).map((x) => ({ id: x.id, name: x.name, categories: x.categories, needs: x.needs })),
          link: true,
          // Whether Gemma is built in (the key itself never leaves the server).
          ai: serverAIKey(opts.env) ? { model: (opts.env.GEMMA_MODEL ?? '').trim() || DEFAULT_SERVER_MODEL } : null,
        }, 200, 'private, max-age=300');
      case 'search': {
        const q = cleanQuery(p.get('q'), p.get('type'));
        return json(await search(q, ctx, 'server'), 200, 'private, max-age=300');
      }
      case 'details': {
        const provider = p.get('provider') as ProviderId;
        const id = p.get('id') ?? '';
        const type = p.get('type') as ItemType;
        if (!(PROVIDER_IDS as readonly string[]).includes(provider) || provider === 'url' || !/^[\w./:-]{1,120}$/.test(id)) return fail('Unknown result.');
        if (!(ITEM_TYPES as readonly string[]).includes(type)) return fail('Unknown kind.');
        const title = (p.get('title') ?? '').slice(0, 200);
        const released = /^\d{4}(-\d{2}){0,2}$/.test(p.get('released') ?? '') ? p.get('released')! : undefined;
        const wikidataId = /^Q\d{1,12}$/.test(p.get('wikidata') ?? '') ? p.get('wikidata')! : undefined;
        const result = await details({
          provider, providerId: id, title, category: type,
          ...(released ? { released } : {}), ...(wikidataId ? { identifiers: { wikidata: wikidataId } } : {}),
        }, ctx, 'server');
        return json({ result }, 200, 'private, max-age=900');
      }
      case 'link': {
        const result: MediaResult = await importLink(p.get('u') ?? '', ctx);
        return json({ result });
      }
      case 'image': {
        const u = p.get('u') ?? '';
        if (!isImageHost(u)) return fail('Not an image host we use.');
        const res = await ctx.fetch(u, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow' });
        if (!res.ok || (res.url && !isImageHost(res.url))) return fail('No image.', 404);
        const type = /^image\/(jpeg|png|webp)/.exec(res.headers.get('content-type') ?? '')?.[0];
        const body = await res.arrayBuffer();
        if (!type || body.byteLength === 0 || body.byteLength > 2 * 1024 * 1024) return fail('No image.', 404);
        return new Response(body, {
          headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=604800', 'X-Content-Type-Options': 'nosniff' },
        });
      }
      default:
        return fail('Not found.', 404);
    }
  } catch (e) {
    return fail(e instanceof SearchError ? e.message : 'The search service had a problem. You can still add it yourself.', e instanceof SearchError ? 400 : 502);
  }
}

export { isPublicHost };
