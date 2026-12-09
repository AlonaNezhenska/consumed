/**
 * Optional lookup of creator and cover. OFF by default.
 *
 * When on, and only when the user taps "Look up", the typed title (and
 * nothing else) is sent to:
 *   - Open Library (books): openlibrary.org, covers from covers.openlibrary.org
 *   - Wikidata (films and series): www.wikidata.org
 *
 * Every response is untrusted: fields are checked and length-limited,
 * images are only fetched over HTTPS from allowlisted hosts, must really be
 * images, and are stored on the device so they work offline.
 */
import type { ItemType } from './model';
import { guessGenre } from './genres';

const KEY = 'consumed:lookup';
const TIMEOUT_MS = 8000;
export const MAX_COVER_BYTES = 2 * 1024 * 1024;

/** Hosts a cover may come from (Open Library redirects to archive.org). */
const COVER_HOSTS = [/^covers\.openlibrary\.org$/, /^([a-z0-9-]+\.)*archive\.org$/];

export function isLookupOn(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export function setLookupOn(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch {
    /* stays off */
  }
}

export const LOOKUP_TYPES: ItemType[] = ['book', 'movie', 'series', 'game', 'album', 'podcast'];
export const lookupService = (type: ItemType) => (type === 'book' ? 'Open Library' : 'Wikidata');

export interface LookupResult {
  title: string;
  creator?: string;
  year?: number;
  /** Remote cover URL; only ever fetched through fetchCover(). */
  coverUrl?: string;
  pages?: number;
  /** Running time, or minutes per episode for series. */
  minutes?: number;
  episodes?: number;
  genre?: string;
}

const count = (v: unknown, max: number): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= max ? v : undefined;

export class LookupError extends Error {}

// --- Response checking -------------------------------------------------

const text = (v: unknown, max = 200): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim().replace(/\s+/g, ' ');
  return t && t.length <= max ? t : undefined;
};

const year = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1000 && v <= 2100 ? v : undefined;

/** Open Library search.json → results. Anything unexpected is dropped. */
export function parseOpenLibrary(data: unknown): LookupResult[] {
  if (typeof data !== 'object' || data === null) return [];
  const docs = (data as { docs?: unknown }).docs;
  if (!Array.isArray(docs)) return [];
  const out: LookupResult[] = [];
  for (const d of docs.slice(0, 8)) {
    if (typeof d !== 'object' || d === null) continue;
    const r = d as Record<string, unknown>;
    const title = text(r.title);
    if (!title) continue;
    const result: LookupResult = { title };
    const author = Array.isArray(r.author_name) ? text(r.author_name[0]) : undefined;
    if (author) result.creator = author;
    const y = year(r.first_publish_year);
    if (y) result.year = y;
    const pages = count(r.number_of_pages_median, 100_000);
    if (pages) result.pages = pages;
    const subjects = Array.isArray(r.subject) ? r.subject.filter((x): x is string => typeof x === 'string' && x.length <= 100) : [];
    const genre = guessGenre(subjects);
    if (genre) result.genre = genre;
    if (typeof r.cover_i === 'number' && Number.isInteger(r.cover_i) && r.cover_i > 0) {
      result.coverUrl = `https://covers.openlibrary.org/b/id/${r.cover_i}-M.jpg?default=false`; // 404 instead of a blank image
    }
    out.push(result);
  }
  return out;
}

const QID = /^Q\d{1,12}$/;
/** Wikidata "instance of" values we accept, by type. */
export type WikidataType = 'movie' | 'series' | 'game' | 'album' | 'podcast';
export const KINDS: Record<WikidataType, string[]> = {
  // film, TV film, feature film, animated film, documentary film, anime film, animated feature film
  movie: ['Q11424', 'Q506240', 'Q24869', 'Q202866', 'Q93204', 'Q20650540', 'Q29168811'],
  // TV series, miniseries, anime TV series, animated series, animated TV series (cartoons), web series
  series: ['Q5398426', 'Q1259759', 'Q63952888', 'Q581714', 'Q117467246', 'Q526877'],
  game: ['Q7889', 'Q4393107', 'Q865493'], // video game, video game remake, video game expansion
  album: ['Q482994', 'Q208569', 'Q169930', 'Q209939', 'Q222910'], // album, studio album, EP, live album, compilation album
  podcast: ['Q24634210', 'Q61855877'], // podcast, podcast series
};
export const WIKIDATA_TYPES = Object.keys(KINDS) as WikidataType[];
/** Who made it: director, creator, developer, performer, host. */
export const CREATOR_PROPS: Record<WikidataType, string[]> = {
  movie: ['P57'],
  series: ['P170'],
  game: ['P178', 'P123'],
  album: ['P175'],
  podcast: ['P371', 'P170', 'P50'],
};
const typeOf = (claims: Claims): WikidataType | undefined => {
  const kinds = claimIds(claims, 'P31');
  return WIKIDATA_TYPES.find((t) => kinds.some((k) => KINDS[t].includes(k)));
};

type Claims = Record<string, unknown>;
const claimValues = (claims: Claims, prop: string): unknown[] => {
  const list = claims[prop];
  if (!Array.isArray(list)) return [];
  return list.map((c) => (c as { mainsnak?: { datavalue?: { value?: unknown } } })?.mainsnak?.datavalue?.value);
};
const claimIds = (claims: Claims, prop: string) =>
  claimValues(claims, prop)
    .map((v) => (typeof v === 'object' && v !== null ? (v as { id?: unknown }).id : undefined))
    .filter((id): id is string => typeof id === 'string' && QID.test(id));
const claimYear = (claims: Claims, prop: string) => {
  for (const v of claimValues(claims, prop)) {
    const t = typeof v === 'object' && v !== null ? (v as { time?: unknown }).time : undefined;
    const m = typeof t === 'string' ? /^\+(\d{4})-/.exec(t) : null;
    if (m) return year(Number(m[1]));
  }
  return undefined;
};

export interface WikidataEntity {
  id: string;
  type: WikidataType;
  label: string;
  directorIds: string[];
  genreIds: string[];
  year?: number;
  minutes?: number;
  episodes?: number;
}

/** A Wikidata quantity in minutes (unit Q7727) or hours (Q25235). */
const claimMinutes = (claims: Claims, prop: string) => {
  for (const v of claimValues(claims, prop)) {
    if (typeof v !== 'object' || v === null) continue;
    const q = v as { amount?: unknown; unit?: unknown };
    const n = typeof q.amount === 'string' ? Number(q.amount) : NaN;
    if (!Number.isFinite(n) || n <= 0) continue;
    if (typeof q.unit === 'string' && q.unit.endsWith('/Q7727')) return count(Math.round(n), 100_000);
    if (typeof q.unit === 'string' && q.unit.endsWith('/Q25235')) return count(Math.round(n * 60), 100_000);
  }
  return undefined;
};
const claimCount = (claims: Claims, prop: string) => {
  for (const v of claimValues(claims, prop)) {
    const q = typeof v === 'object' && v !== null ? (v as { amount?: unknown }).amount : undefined;
    const n = typeof q === 'string' ? Number(q) : NaN;
    const c = count(n, 10_000);
    if (c) return c;
  }
  return undefined;
};

/**
 * wbgetentities → films, series, games, albums or podcasts, in the given order.
 * With a type, only that kind is kept; without, each entity keeps its own kind.
 */
export function parseWikidataEntities(data: unknown, type: WikidataType | undefined, order: string[]): WikidataEntity[] {
  if (typeof data !== 'object' || data === null) return [];
  const entities = (data as { entities?: unknown }).entities;
  if (typeof entities !== 'object' || entities === null) return [];
  const out: WikidataEntity[] = [];
  for (const id of order) {
    if (!QID.test(id) || !Object.hasOwn(entities, id)) continue;
    const e = (entities as Record<string, unknown>)[id];
    if (typeof e !== 'object' || e === null) continue;
    const ent = e as { labels?: { en?: { value?: unknown } }; claims?: unknown };
    const label = text(ent.labels?.en?.value);
    const claims = (typeof ent.claims === 'object' && ent.claims !== null ? ent.claims : {}) as Claims;
    const kind = type && claimIds(claims, 'P31').some((k) => KINDS[type].includes(k)) ? type : type ? undefined : typeOf(claims);
    if (!label || !kind) continue;
    const y = kind === 'series' || kind === 'podcast' ? claimYear(claims, 'P580') ?? claimYear(claims, 'P577') : claimYear(claims, 'P577');
    const directors = [...new Set(CREATOR_PROPS[kind].flatMap((prop) => claimIds(claims, prop)))];
    const minutes = kind === 'movie' || kind === 'series' ? claimMinutes(claims, 'P2047') : undefined;
    const episodes = kind === 'series' || kind === 'podcast' ? claimCount(claims, 'P1113') : undefined;
    out.push({
      id, type: kind, label, directorIds: directors.slice(0, 2), genreIds: claimIds(claims, 'P136').slice(0, 3),
      ...(y ? { year: y } : {}), ...(minutes ? { minutes } : {}), ...(episodes ? { episodes } : {}),
    });
  }
  return out;
}

/** wbsearchentities → candidate ids. */
export function parseWikidataSearch(data: unknown): string[] {
  const list = typeof data === 'object' && data !== null ? (data as { search?: unknown }).search : undefined;
  if (!Array.isArray(list)) return [];
  return list
    .map((s) => (typeof s === 'object' && s !== null ? (s as { id?: unknown }).id : undefined))
    .filter((id): id is string => typeof id === 'string' && QID.test(id))
    .slice(0, 20);
}

/** wbgetentities (labels only) → id → name. */
export function parseLabels(data: unknown): Map<string, string> {
  const map = new Map<string, string>();
  const entities = typeof data === 'object' && data !== null ? (data as { entities?: unknown }).entities : undefined;
  if (typeof entities !== 'object' || entities === null) return map;
  for (const [id, e] of Object.entries(entities)) {
    const label = text((e as { labels?: { en?: { value?: unknown } } })?.labels?.en?.value);
    if (QID.test(id) && label) map.set(id, label);
  }
  return map;
}

export function isAllowedCoverUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password && COVER_HOSTS.some((re) => re.test(url.hostname));
  } catch {
    return false;
  }
}

// --- Network -----------------------------------------------------------

type Fetch = typeof fetch;

async function getJSON(url: string, f: Fetch, retry = true): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await f(url, {
      signal: ctrl.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
    });
    // Asked to slow down: wait a moment (at most 3 s) and try once more.
    if (res.status === 429 && retry) {
      clearTimeout(timer);
      const wait = Math.min(3, Math.max(1, Number(res.headers?.get?.('Retry-After')) || 1.5));
      await new Promise((r) => setTimeout(r, wait * 1000));
      return await getJSON(url, f, false);
    }
    if (!res.ok) throw new LookupError('bad status');
    return await res.json();
  } catch {
    throw new LookupError("Lookup isn't available right now. You can still save.");
  } finally {
    clearTimeout(timer);
  }
}

function guard(title: string): string {
  if (!isLookupOn()) throw new LookupError('Lookup is off.');
  const q = title.trim();
  if (!q) throw new LookupError('Type a title first.');
  return q.slice(0, 200);
}

/** Sends only the title. */
export async function lookup(type: ItemType, title: string, f: Fetch = fetch): Promise<LookupResult[]> {
  const q = guard(title);
  if (type === 'book') {
    const url = `https://openlibrary.org/search.json?${new URLSearchParams({
      title: q, fields: 'title,author_name,first_publish_year,cover_i,number_of_pages_median,subject', limit: '8',
    })}`;
    return parseOpenLibrary(await getJSON(url, f));
  }
  if (!(WIKIDATA_TYPES as string[]).includes(type)) return [];
  return (await lookupWikidata(q, f, type as WikidataType)).map(({ type: _t, ...r }) => r);
}

/**
 * One Wikidata search for films, series, games, albums and podcasts at once:
 * each hit is sorted into its own type. Sends only the title.
 */
/** Recent answers, so retyping the same title doesn't ask Wikidata again. */
const wikidataCache = new Map<string, (LookupResult & { type: WikidataType })[]>();

export async function lookupWikidata(title: string, f: Fetch = fetch, only?: WikidataType): Promise<(LookupResult & { type: WikidataType })[]> {
  const q = guard(title);
  const key = `${only ?? '*'}:${q.toLowerCase()}`;
  const hit = wikidataCache.get(key);
  if (hit) return hit;
  const found = await searchWikidata(q, f, only);
  if (wikidataCache.size > 40) wikidataCache.clear();
  wikidataCache.set(key, found);
  return found;
}

async function searchWikidata(q: string, f: Fetch, only?: WikidataType): Promise<(LookupResult & { type: WikidataType })[]> {
  const api = 'https://www.wikidata.org/w/api.php?';
  const ids = parseWikidataSearch(await getJSON(api + new URLSearchParams({
    action: 'wbsearchentities', search: q, language: 'en', type: 'item', limit: '20', format: 'json', origin: '*',
  }), f));
  if (ids.length === 0) return [];
  const entities = parseWikidataEntities(await getJSON(api + new URLSearchParams({
    action: 'wbgetentities', ids: ids.join('|'), props: 'labels|claims', languages: 'en', format: 'json', origin: '*',
  }), f), only, ids).slice(0, 8);
  const people = [...new Set(entities.flatMap((e) => [...e.directorIds, ...e.genreIds]))].slice(0, 50);
  const names = people.length
    ? parseLabels(await getJSON(api + new URLSearchParams({
        action: 'wbgetentities', ids: people.join('|'), props: 'labels', languages: 'en', format: 'json', origin: '*',
      }), f))
    : new Map<string, string>();
  return entities.map((e) => {
    const creator = [...new Set(e.directorIds.map((id) => names.get(id)).filter(Boolean))].join(', ');
    const genre = guessGenre(e.genreIds.map((id) => names.get(id) ?? ''));
    return {
      type: e.type, title: e.label, ...(creator ? { creator } : {}), ...(e.year ? { year: e.year } : {}),
      ...(e.minutes ? { minutes: e.minutes } : {}), ...(e.episodes ? { episodes: e.episodes } : {}),
      ...(genre ? { genre } : {}),
    };
  });
}

/** Downloads a cover so it can be stored on the device. */
export async function fetchCover(url: string, f: Fetch = fetch): Promise<Blob> {
  if (!isLookupOn()) throw new LookupError('Lookup is off.');
  if (!isAllowedCoverUrl(url)) throw new LookupError('That cover is from a site we don’t load images from.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await f(url, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    // Redirects must stay on allowlisted hosts too.
    if (!res.ok || (res.url && !isAllowedCoverUrl(res.url))) throw new Error();
    const blob = await res.blob();
    if (!/^image\/(jpeg|png|webp)$/.test(blob.type) || blob.size === 0 || blob.size > MAX_COVER_BYTES) throw new Error();
    return blob;
  } catch {
    throw new LookupError("Couldn't get the cover. You can still save.");
  } finally {
    clearTimeout(timer);
  }
}
