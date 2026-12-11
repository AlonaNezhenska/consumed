/**
 * The universal search: one question, every source that fits, one list back.
 *
 * Sources are plugged in through PROVIDERS; adding a new database is one
 * file and one line here. Results from different databases that describe the
 * same thing are merged (so Dune from Open Library and Google Books is one
 * result with both ids), ranked by how well they match, and cached.
 */
import { ITEM_TYPES, type ItemType } from '../model';
import { doiOf, isbnOf, yearOf } from './clean';
import { googleBooks, openLibrary } from './providers/books';
import { tmdb } from './providers/tmdb';
import { wikidata, wikidataDetails, wikidataRelatedFor } from './providers/wikidata';
import { igdb } from './providers/games';
import { itunes, listenNotes } from './providers/audio';
import { crossref, openAlex } from './providers/papers';
import { aniList } from './providers/anilist';
import { SearchError, type Context, type MediaResult, type Provider, type ProviderId, type Query, type RelationHint } from './types';

/** In order of trust: earlier sources win when two describe the same thing. */
export const PROVIDERS: readonly Provider[] = [tmdb, igdb, googleBooks, openLibrary, aniList, listenNotes, crossref, openAlex, itunes, wikidata];

/** Kinds you can search, with the sources behind each (for the "where from" note). */
export const SEARCHABLE: readonly ItemType[] = ['book', 'movie', 'series', 'game', 'podcast', 'album', 'article'];

export function available(p: Provider, ctx: Context, where: 'server' | 'browser'): boolean {
  if (where === 'browser') return p.browser;
  return !(p.needs ?? []).some((k) => !ctx.env[k]);
}

/** Which sources answer a query here. Keyed sources replace their keyless stand-ins. */
export function pickProviders(q: Query, ctx: Context, where: 'server' | 'browser'): Provider[] {
  const on = PROVIDERS.filter((p) => available(p, ctx, where));
  const has = (id: ProviderId) => on.some((p) => p.id === id);
  return on.filter((p) => {
    // Manga and anime ask AniList alone; a plain book, film or series search leaves it out.
    if (q.manga || q.anime) return p.id === 'anilist';
    if (p.id === 'anilist' && q.category) return false;
    if (q.category && !p.categories.includes(q.category)) return false;
    // Articles only when asked for, or when the words look like a paper (a DOI).
    if (p.categories.length === 1 && p.categories[0] === 'article' && !q.category && !doiOf(q.text)) return false;
    // With TMDB, Wikidata is used for games, albums and podcasts and for relations, not films.
    if (p.id === 'wikidata' && has('tmdb') && (q.category === 'movie' || q.category === 'series')) return false;
    if (p.id === 'wikidata' && has('igdb') && q.category === 'game') return false;
    return true;
  });
}

// --- Merging -----------------------------------------------------------

const norm = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/^(the|a|an) /, '').replace(/[^a-z0-9]+/g, ' ').trim();

function sameThing(a: MediaResult, b: MediaResult): boolean {
  const ia = a.identifiers ?? {};
  const ib = b.identifiers ?? {};
  for (const k of ['isbn', 'doi', 'imdb', 'wikidata'] as const) if (ia[k] && ib[k]) return ia[k] === ib[k];
  if (a.category !== b.category || !!a.audiobook !== !!b.audiobook) return false;
  if (norm(a.title) !== norm(b.title)) return false;
  const ya = yearOf(a.released);
  const yb = yearOf(b.released);
  return !ya || !yb || Math.abs(ya - yb) <= 1;
}

/** The first result keeps its say; the others fill what it's missing. */
export function mergeResults(list: MediaResult[]): MediaResult[] {
  const out: MediaResult[] = [];
  for (const r of list) {
    const twin = out.find((o) => sameThing(o, r));
    if (!twin) {
      out.push({ ...r, identifiers: { ...r.identifiers } });
      continue;
    }
    (twin.also ??= []).push({ provider: r.provider, providerId: r.providerId });
    twin.identifiers = { ...r.identifiers, ...twin.identifiers };
    for (const k of ['description', 'creator', 'released', 'coverUrl', 'publisher', 'pages', 'minutes', 'episodes', 'genre', 'subcategory'] as const) {
      if (twin[k] === undefined && r[k] !== undefined) (twin as unknown as Record<string, unknown>)[k] = r[k];
    }
    if (!twin.genres?.length && r.genres?.length) twin.genres = r.genres;
    if (r.relations?.length) twin.relations = [...(twin.relations ?? []), ...r.relations];
  }
  return out;
}

/** Exact titles first, then ones that start with the words, then the rest; covers break ties. */
export function rank(list: MediaResult[], q: Query): MediaResult[] {
  const want = norm(q.text);
  const isbn = isbnOf(q.text);
  const doi = doiOf(q.text);
  const score = (r: MediaResult, i: number) => {
    const t = norm(r.title);
    let s = 0;
    if (isbn && r.identifiers?.isbn === isbn) s += 100;
    if (doi && r.identifiers?.doi === doi) s += 100;
    if (t === want) s += 40;
    else if (t.startsWith(want)) s += 25;
    else if (want.split(' ').every((w) => t.includes(w))) s += 12;
    else if (r.creator && norm(r.creator).includes(want)) s += 10;
    if (q.category && r.category === q.category) s += 10;
    if (r.coverUrl) s += 4;
    if (r.also?.length) s += 3 * r.also.length;
    return s - i * 0.05;
  };
  return list
    .map((r, i) => [r, score(r, i)] as const)
    .sort((a, b) => b[1] - a[1])
    .map(([r]) => r);
}

// --- Caching and limits --------------------------------------------------

export class TTLCache<T> {
  private map = new Map<string, { at: number; value: T }>();
  constructor(private ttl: number, private max: number) {}
  get(key: string): T | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (Date.now() - hit.at > this.ttl) {
      this.map.delete(key);
      return undefined;
    }
    // Recently used stays longest.
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.value;
  }
  set(key: string, value: T): void {
    this.map.delete(key);
    this.map.set(key, { at: Date.now(), value });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value!);
  }
}

/** Requests per minute a source is asked at most, within its published limits. */
const PER_MINUTE: Partial<Record<ProviderId, number>> = {
  itunes: 18, openlibrary: 60, wikidata: 60, crossref: 60, openalex: 60, googlebooks: 60, tmdb: 120, igdb: 120, listennotes: 30,
};

export class Limiter {
  private stamps = new Map<string, number[]>();
  constructor(private perMinute: (key: string) => number) {}
  /** True when there's room for one more request now. */
  take(key: string, now = Date.now()): boolean {
    const list = (this.stamps.get(key) ?? []).filter((t) => now - t < 60_000);
    if (list.length >= this.perMinute(key)) {
      this.stamps.set(key, list);
      return false;
    }
    list.push(now);
    this.stamps.set(key, list);
    return true;
  }
}

const searchCache = new TTLCache<MediaResult[]>(15 * 60_000, 500);
const detailCache = new TTLCache<MediaResult | null>(60 * 60_000, 300);
const providerLimit = new Limiter((k) => PER_MINUTE[k as ProviderId] ?? 60);

export interface SearchAnswer {
  results: MediaResult[];
  /** Sources that didn't answer (busy or down); the rest still did. */
  unavailable: string[];
  /** Who the results came from, for attribution. */
  sources: { id: ProviderId; name: string; attribution: string }[];
}

export function cleanQuery(text: unknown, category: unknown): Query {
  if (typeof text !== 'string') throw new SearchError('Type something to search for.');
  const t = text.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (t.length < 2) throw new SearchError('Type something to search for.');
  if (category === 'manga') return { text: t, category: 'book', manga: true, limit: 8 };
  if (category === 'anime') return { text: t, anime: true, limit: 8 };
  const cat = typeof category === 'string' && (ITEM_TYPES as readonly string[]).includes(category) ? (category as ItemType) : undefined;
  return { text: t, ...(cat ? { category: cat } : {}), limit: 8 };
}

export async function search(q: Query, ctx: Context, where: 'server' | 'browser'): Promise<SearchAnswer> {
  const providers = pickProviders(q, ctx, where);
  const unavailable: string[] = [];
  const settled = await Promise.all(providers.map(async (p) => {
    const key = `${p.id}|${q.manga ? 'manga' : q.anime ? 'anime' : q.category ?? '*'}|${q.text.toLowerCase()}`;
    const hit = searchCache.get(key);
    if (hit) return hit;
    if (!providerLimit.take(p.id)) {
      unavailable.push(p.name);
      return [];
    }
    try {
      const found = await p.search(q, ctx);
      searchCache.set(key, found);
      return found;
    } catch {
      unavailable.push(p.name);
      return [];
    }
  }));
  const merged = rank(mergeResults(settled.flat()), q).slice(0, 24);
  const used = new Set(merged.flatMap((r) => [r.provider, ...(r.also ?? []).map((a) => a.provider)]));
  return {
    results: merged,
    unavailable,
    sources: PROVIDERS.filter((p) => used.has(p.id)).map((p) => ({ id: p.id, name: p.name, attribution: p.attribution })),
  };
}

/** Full details and related titles for one picked result. */
export async function details(r: Pick<MediaResult, 'provider' | 'providerId' | 'title' | 'category' | 'identifiers' | 'released'>, ctx: Context, where: 'server' | 'browser'): Promise<MediaResult | null> {
  const key = `${r.provider}:${r.providerId}`;
  const cached = detailCache.get(key);
  if (cached !== undefined) return cached;
  const p = PROVIDERS.find((x) => x.id === r.provider);
  let full: MediaResult | null = null;
  if (p?.details && available(p, ctx, where) && providerLimit.take(p.id)) {
    full = await p.details(r.providerId, ctx).catch(() => null);
  }
  // Related titles: the source's own, plus Wikidata's view of franchises, spin-offs and adaptations.
  let extra: RelationHint[] = [];
  if (r.provider !== 'wikidata' && providerLimit.take('wikidata')) {
    const wid = full?.identifiers?.wikidata ?? r.identifiers?.wikidata;
    extra = await (wid
      ? wikidataDetails(wid, ctx).then((d) => d?.relations ?? [])
      : wikidataRelatedFor({ title: r.title, category: r.category, identifiers: r.identifiers, released: r.released }, ctx)
    ).catch(() => []);
  }
  const base = full ?? null;
  if (base) base.relations = dedupeRelations([...(base.relations ?? []), ...extra], base);
  const out = base ?? (extra.length ? ({ ...(r as MediaResult), relations: dedupeRelations(extra, r as MediaResult) }) : null);
  detailCache.set(key, out);
  return out;
}

function dedupeRelations(list: RelationHint[], me: Pick<MediaResult, 'title'>): RelationHint[] {
  const seen = new Set<string>([norm(me.title)]);
  const out: RelationHint[] = [];
  for (const h of list) {
    const k = norm(h.title);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(h);
  }
  return out.slice(0, 30);
}
