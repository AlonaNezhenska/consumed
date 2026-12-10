/**
 * What search knows about an item, kept with it: where it came from (so it's
 * recognised again and not added twice), the original details (so editing
 * never loses them), and links to other items in your library.
 *
 * Like the rest of the model, this is checked field by field: anything
 * unexpected is dropped, never trusted.
 */
import { ID_KINDS, INVERSE, LINK_KINDS, PROVIDER_IDS, type IdKind, type Identifiers, type LinkKind, type MediaResult, type ProviderId } from './search/types';
import type { Item, ItemType } from './model';

export interface ItemMeta {
  /** The database it was found in, and its id there. */
  source?: { provider: ProviderId; id: string; url?: string };
  /** Other databases that know it. */
  also?: { provider: ProviderId; id: string }[];
  identifiers?: Identifiers;
  subcategory?: string;
  altTitles?: string[];
  description?: string;
  /** YYYY, YYYY-MM or YYYY-MM-DD. */
  released?: string;
  publisher?: string;
  /** The database's own genres. */
  genres?: string[];
  /** As found, before any edits. */
  original?: { title: string; creator?: string };
  /** Suggested relations you turned down, so they aren't suggested again. */
  dismissed?: string[];
}

export interface ItemLink {
  to: string;
  kind: LinkKind;
}

const str = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t && t.length <= max ? t : undefined;
};
const isProvider = (v: unknown): v is ProviderId => typeof v === 'string' && (PROVIDER_IDS as readonly string[]).includes(v);
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;
const URL_RE = /^https:\/\/[^\s<>"]{1,490}$/;

/** Returns the cleaned meta, or undefined when nothing usable is left. */
export function cleanMeta(raw: unknown): ItemMeta | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const out: ItemMeta = {};
  const src = o.source as Record<string, unknown> | undefined;
  if (src && typeof src === 'object' && isProvider(src.provider) && str(src.id, 500)) {
    out.source = { provider: src.provider, id: str(src.id, 500)! };
    const url = str(src.url, 500);
    if (url && URL_RE.test(url)) out.source.url = url;
  }
  if (Array.isArray(o.also)) {
    const also = o.also
      .map((a) => (a && typeof a === 'object' ? (a as Record<string, unknown>) : {}))
      .filter((a) => isProvider(a.provider) && str(a.id, 500))
      .slice(0, 8)
      .map((a) => ({ provider: a.provider as ProviderId, id: str(a.id, 500)! }));
    if (also.length) out.also = also;
  }
  if (o.identifiers && typeof o.identifiers === 'object') {
    const ids: Identifiers = {};
    for (const [k, v] of Object.entries(o.identifiers as Record<string, unknown>)) {
      if ((ID_KINDS as readonly string[]).includes(k) && str(v, 500)) ids[k as IdKind] = str(v, 500)!;
    }
    if (Object.keys(ids).length) out.identifiers = ids;
  }
  const sub = str(o.subcategory, 80);
  if (sub) out.subcategory = sub;
  if (Array.isArray(o.altTitles)) {
    const alt = o.altTitles.map((t) => str(t, 300)).filter((t): t is string => !!t).slice(0, 5);
    if (alt.length) out.altTitles = alt;
  }
  const desc = str(o.description, 5000);
  if (desc) out.description = desc;
  if (typeof o.released === 'string' && DATE.test(o.released)) out.released = o.released;
  const pub = str(o.publisher, 200);
  if (pub) out.publisher = pub;
  if (Array.isArray(o.genres)) {
    const g = o.genres.map((t) => str(t, 80)).filter((t): t is string => !!t).slice(0, 10);
    if (g.length) out.genres = g;
  }
  const orig = o.original as Record<string, unknown> | undefined;
  if (orig && typeof orig === 'object' && str(orig.title, 300)) {
    out.original = { title: str(orig.title, 300)! };
    const c = str(orig.creator, 300);
    if (c) out.original.creator = c;
  }
  if (Array.isArray(o.dismissed)) {
    const d = o.dismissed.map((t) => str(t, 300)).filter((t): t is string => !!t).slice(0, 200);
    if (d.length) out.dismissed = d;
  }
  return Object.keys(out).length ? out : undefined;
}

export function cleanLinks(raw: unknown): ItemLink[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ItemLink[] = [];
  for (const l of raw.slice(0, 300)) {
    const o = l && typeof l === 'object' ? (l as Record<string, unknown>) : {};
    const to = str(o.to, 64);
    if (!to || !(LINK_KINDS as readonly string[]).includes(o.kind as string)) continue;
    if (!out.some((x) => x.to === to && x.kind === o.kind)) out.push({ to, kind: o.kind as LinkKind });
  }
  return out.length ? out : undefined;
}

/** Meta to keep from a search result. */
export function metaFromResult(r: MediaResult): ItemMeta {
  return cleanMeta({
    source: { provider: r.provider, id: r.providerId, url: r.url },
    also: r.also?.map((a) => ({ provider: a.provider, id: a.providerId })),
    identifiers: r.identifiers,
    subcategory: r.subcategory,
    altTitles: r.altTitles,
    description: r.description,
    released: r.released,
    publisher: r.publisher,
    genres: r.genres,
    original: { title: r.title, creator: r.creator },
  }) ?? {};
}

// --- Telling items apart ------------------------------------------------

export const normTitle = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/^(the|a|an) /, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Keys that identify something across databases: provider ids and ISBN, DOI, IMDb, Wikidata. */
export function keysOf(x: { meta?: ItemMeta } | Pick<MediaResult, 'provider' | 'providerId' | 'also' | 'identifiers'>): string[] {
  const keys: string[] = [];
  if ('provider' in x) {
    keys.push(`${x.provider}:${x.providerId}`);
    for (const a of x.also ?? []) keys.push(`${a.provider}:${a.providerId}`);
    for (const [k, v] of Object.entries(x.identifiers ?? {})) if (v) keys.push(`${k}=${v.toLowerCase()}`);
  } else if (x.meta) {
    if (x.meta.source) keys.push(`${x.meta.source.provider}:${x.meta.source.id}`);
    for (const a of x.meta.also ?? []) keys.push(`${a.provider}:${a.id}`);
    for (const [k, v] of Object.entries(x.meta.identifiers ?? {})) if (v) keys.push(`${k}=${v.toLowerCase()}`);
  }
  return keys;
}

/** An item already in the library that is this result, if any. */
export function findDuplicate(
  items: readonly Pick<Item, 'id' | 'type' | 'title' | 'meta' | 'deletedAt'>[],
  r: Pick<MediaResult, 'provider' | 'providerId' | 'also' | 'identifiers' | 'title' | 'category'>,
): Pick<Item, 'id' | 'type' | 'title'> | undefined {
  const want = new Set(keysOf(r));
  const live = items.filter((i) => !i.deletedAt);
  return (
    live.find((i) => keysOf(i).some((k) => want.has(k))) ??
    // Added by hand earlier: same kind and same title.
    live.find((i) => !i.meta?.source && i.type === r.category && normTitle(i.title) === normTitle(r.title))
  );
}

/** Same check for a related title that may already be in the library. */
export function findByHint(
  items: readonly Pick<Item, 'id' | 'type' | 'title' | 'meta' | 'deletedAt'>[],
  h: { title: string; category?: ItemType; provider?: ProviderId; providerId?: string },
): Pick<Item, 'id' | 'type' | 'title'> | undefined {
  const key = h.provider && h.providerId ? `${h.provider}:${h.providerId}` : '';
  const live = items.filter((i) => !i.deletedAt);
  return (
    (key ? live.find((i) => keysOf(i).includes(key)) : undefined) ??
    live.find((i) => (!h.category || i.type === h.category) && normTitle(i.title) === normTitle(h.title))
  );
}

export const hintKey = (h: { title: string; provider?: string; providerId?: string }) =>
  h.provider && h.providerId ? `${h.provider}:${h.providerId}` : `title:${normTitle(h.title)}`;

export { INVERSE };
