/**
 * Wikidata (no key): films, series, games, albums and podcasts, and, for
 * anything, how titles relate: series, sequels, adaptations, spin-offs and
 * franchises. Used to suggest connections such as Adventure Time →
 * Adventure Time: Distant Lands.
 */
import { guessGenre, isAnimated } from '../../genres';
import { CREATOR_PROPS, KINDS, type WikidataType } from '../../lookup';
import type { ItemType } from '../../model';
import { arr, count, date, getJSON, obj, result, text } from '../clean';
import type { Context, LinkKind, MediaResult, Provider, RelationHint } from '../types';

const API = 'https://www.wikidata.org/w/api.php?';
const QID = /^Q\d{1,12}$/;

/** Written works, so relations can point at books too. */
const BOOK_KINDS = ['Q7725634', 'Q8261', 'Q571', 'Q47461344', 'Q1004', 'Q21198342', 'Q14406742', 'Q277759', 'Q1667921'];
const ALL_KINDS: [ItemType, string[]][] = [...(Object.entries(KINDS) as [WikidataType, string[]][]), ['book', BOOK_KINDS]];
/** Seasons of a TV series. */
const SEASON = 'Q3464665';

type Claims = Record<string, unknown>;
const values = (c: Claims, p: string) => arr(c[p]).map((x) => obj(obj(obj(x).mainsnak).datavalue).value);
const ids = (c: Claims, p: string) =>
  values(c, p).map((v) => obj(v).id).filter((id): id is string => typeof id === 'string' && QID.test(id));
const firstDate = (c: Claims, ...props: string[]) => {
  for (const p of props) for (const v of values(c, p)) {
    const d = date(obj(v).time);
    if (d) return d;
  }
  return undefined;
};
const quantity = (c: Claims, p: string, minutes = false) => {
  for (const v of values(c, p)) {
    const q = obj(v);
    const n = Number(q.amount);
    if (!Number.isFinite(n) || n <= 0) continue;
    if (!minutes) return count(Math.round(n), 10_000);
    if (typeof q.unit === 'string' && q.unit.endsWith('/Q7727')) return count(Math.round(n), 100_000);
    if (typeof q.unit === 'string' && q.unit.endsWith('/Q25235')) return count(Math.round(n * 60), 100_000);
  }
  return undefined;
};

export function categoryOf(claims: Claims): ItemType | undefined {
  const kinds = ids(claims, 'P31');
  if (kinds.includes(SEASON)) return 'series';
  return ALL_KINDS.find(([, list]) => kinds.some((k) => list.includes(k)))?.[0];
}

interface Entity {
  id: string;
  label: string;
  description?: string;
  claims: Claims;
}

export function parseEntities(data: unknown): Map<string, Entity> {
  const map = new Map<string, Entity>();
  for (const [id, e] of Object.entries(obj(obj(data).entities))) {
    if (!QID.test(id)) continue;
    const ent = obj(e);
    const label = text(obj(obj(ent.labels).en).value);
    if (!label) continue;
    const description = text(obj(obj(ent.descriptions).en).value, 120);
    map.set(id, { id, label, ...(description ? { description } : {}), claims: obj(ent.claims) });
  }
  return map;
}

async function entities(list: string[], ctx: Context, props = 'labels|descriptions|claims'): Promise<Map<string, Entity>> {
  const out = new Map<string, Entity>();
  const unique = [...new Set(list.filter((id) => QID.test(id)))];
  for (let i = 0; i < unique.length; i += 50) {
    const chunk = unique.slice(i, i + 50);
    const data = await getJSON(API + new URLSearchParams({
      action: 'wbgetentities', ids: chunk.join('|'), props, languages: 'en', format: 'json', origin: '*',
    }), ctx);
    for (const [k, v] of parseEntities(data)) out.set(k, v);
  }
  return out;
}

async function searchIds(q: string, ctx: Context): Promise<string[]> {
  const data = await getJSON(API + new URLSearchParams({
    action: 'wbsearchentities', search: q, language: 'en', type: 'item', limit: '20', format: 'json', origin: '*',
  }), ctx);
  return arr(obj(data).search).map((s) => obj(s).id).filter((id): id is string => typeof id === 'string' && QID.test(id));
}

/** Items carrying a statement, e.g. everything in a franchise (haswbstatement:P8345=Q…). */
async function withStatement(prop: string, target: string, ctx: Context): Promise<string[]> {
  if (!QID.test(target) || !/^P\d{1,6}$/.test(prop)) return [];
  const data = await getJSON(API + new URLSearchParams({
    action: 'query', list: 'search', srsearch: `haswbstatement:${prop}=${target}`, srlimit: '25', srnamespace: '0', format: 'json', origin: '*',
  }), ctx);
  return arr(obj(obj(data).query).search).map((s) => obj(s).title).filter((id): id is string => typeof id === 'string' && QID.test(id));
}

function toResult(e: Entity, category: ItemType, names: Map<string, Entity>): MediaResult {
  const c = e.claims;
  const wd = category === 'book' ? undefined : (category as WikidataType);
  const creators = wd ? [...new Set(CREATOR_PROPS[wd].flatMap((p) => ids(c, p)))] : ids(c, 'P50');
  const genreNames = ids(c, 'P136').map((g) => names.get(g)?.label).filter((g): g is string => !!g);
  const subcategory = e.description && e.description.length <= 60 ? e.description[0]!.toUpperCase() + e.description.slice(1) : undefined;
  return result('wikidata', e.id, {
    category,
    subcategory,
    title: e.label,
    creator: creators.map((p) => names.get(p)?.label).filter(Boolean).slice(0, 2).join(', ') || undefined,
    released: category === 'series' || category === 'podcast' ? firstDate(c, 'P580', 'P577') : firstDate(c, 'P577', 'P571'),
    genres: genreNames.slice(0, 5),
    genre: guessGenre(genreNames),
    ...((category === 'movie' || category === 'series') && isAnimated(genreNames) ? { animated: true } : {}),
    minutes: category === 'movie' || category === 'series' ? quantity(c, 'P2047', true) : undefined,
    episodes: category === 'series' || category === 'podcast' ? quantity(c, 'P1113') : undefined,
    url: `https://www.wikidata.org/wiki/${e.id}`,
    identifiers: {
      wikidata: e.id,
      ...(typeof values(c, 'P345')[0] === 'string' && /^tt\d{5,10}$/.test(values(c, 'P345')[0] as string) ? { imdb: values(c, 'P345')[0] as string } : {}),
    },
  });
}

/** Names for the people and genres an entity points to. */
async function namesFor(list: Entity[], ctx: Context): Promise<Map<string, Entity>> {
  const want = list.flatMap((e) => [
    ...Object.values(CREATOR_PROPS).flat().flatMap((p) => ids(e.claims, p)).slice(0, 4),
    ...ids(e.claims, 'P50').slice(0, 2),
    ...ids(e.claims, 'P136').slice(0, 4),
  ]);
  return want.length ? entities(want.slice(0, 100), ctx, 'labels') : new Map();
}

export async function wikidataSearch(q: string, category: ItemType | undefined, ctx: Context): Promise<MediaResult[]> {
  const found = await searchIds(q, ctx);
  if (!found.length) return [];
  const ents = await entities(found, ctx);
  const kept: [Entity, ItemType][] = [];
  for (const id of found) {
    const e = ents.get(id);
    const cat = e && categoryOf(e.claims);
    // Books come from the book databases; Wikidata adds screen, games, music and podcasts.
    if (!e || !cat || cat === 'book' || (category && cat !== category)) continue;
    kept.push([e, cat]);
  }
  const names = await namesFor(kept.map(([e]) => e).slice(0, 10), ctx);
  return kept.slice(0, 10).map(([e, cat]) => toResult(e, cat, names));
}

const RELATION_PROPS: [string, LinkKind][] = [
  ['P179', 'part_of'], ['P361', 'part_of'], ['P527', 'has_part'], ['P155', 'prequel'], ['P156', 'sequel'],
  ['P144', 'adaptation_of'], ['P4969', 'adapted_as'], ['P8345', 'same_universe'], ['P1434', 'same_universe'],
];

/** One entity with everything it is connected to. */
export async function wikidataDetails(id: string, ctx: Context): Promise<MediaResult | null> {
  if (!QID.test(id)) return null;
  const me = (await entities([id], ctx)).get(id);
  const cat = me && categoryOf(me.claims);
  if (!me || !cat) return null;
  const names = await namesFor([me], ctx);
  const out = toResult(me, cat, names);
  out.relations = await wikidataRelations(me, ctx);
  return out;
}

export async function wikidataRelations(me: Entity, ctx: Context): Promise<RelationHint[]> {
  const direct = new Map<string, LinkKind>();
  /** Franchises and universes it belongs to, and the series it's part of. */
  const universes: string[] = [];
  const series: string[] = [];
  for (const [prop, kind] of RELATION_PROPS) {
    for (const target of ids(me.claims, prop).slice(0, 12)) {
      if (target === me.id) continue;
      if (kind === 'same_universe') universes.push(target);
      if (prop === 'P179') series.push(target);
      if (!direct.has(target)) direct.set(target, kind);
    }
  }
  const groups = [...universes, ...series];
  // Siblings in the same franchise or series, works based on this one, and titles that start with this one.
  const settle = (p: Promise<string[]>) => p.catch(() => [] as string[]);
  const siblings = [
    ...(universes[0] ? await settle(withStatement('P8345', universes[0], ctx)) : []),
    ...(series[0] ? await settle(withStatement('P179', series[0], ctx)) : []),
  ];
  const basedOn = await settle(withStatement('P144', me.id, ctx));
  // When this is itself the head of a franchise (Adventure Time), its parts and spin-offs point back to it.
  const inMyUniverse = universes.length ? [] : await settle(withStatement('P8345', me.id, ctx));
  const myParts = await settle(withStatement('P179', me.id, ctx));
  // "Adventure Time: Fionna & Cake"
  const prefixed = await settle(searchIds(`${me.label}:`, ctx));
  const basedOnMe = new Set(basedOn);
  const partsOfMe = new Set(myParts);
  if (inMyUniverse.length) groups.push(me.id);
  const candidates = new Set<string>(direct.keys());
  for (const id of [...siblings, ...basedOn, ...inMyUniverse, ...myParts, ...prefixed].slice(0, 90)) if (id !== me.id) candidates.add(id);
  const ents = await entities([...candidates].slice(0, 100), ctx);
  const myCat = categoryOf(me.claims);
  const prefix = `${me.label.toLowerCase()}:`;
  const hints: RelationHint[] = [];
  for (const id of candidates) {
    const e = ents.get(id);
    const cat = e && categoryOf(e.claims);
    // Only things you can consume (not the franchise or the universe itself).
    if (!e || !cat) continue;
    let kind = direct.get(id);
    if (!kind && partsOfMe.has(id)) kind = 'has_part';
    if (!kind && basedOnMe.has(id)) kind = cat === myCat ? 'spinoff' : 'adapted_as';
    if (!kind && e.label.toLowerCase().startsWith(prefix)) kind = 'spinoff';
    if (!kind) {
      // Found through a shared franchise or series, but only if it really shares one.
      const shared = ['P8345', 'P1434', 'P179'].some((p) => ids(e.claims, p).some((t) => groups.includes(t)));
      if (!shared) continue;
      kind = 'same_universe';
    }
    const released = cat === 'series' ? firstDate(e.claims, 'P580', 'P577') : firstDate(e.claims, 'P577', 'P571');
    const episodes = kind === 'has_part' && cat === 'series' ? quantity(e.claims, 'P1113') : undefined;
    hints.push({ kind, title: e.label, category: cat, provider: 'wikidata', providerId: id, ...(released ? { released } : {}), ...(episodes ? { episodes } : {}) });
  }
  const order: LinkKind[] = ['part_of', 'prequel', 'sequel', 'spinoff', 'has_part', 'adaptation_of', 'adapted_as', 'same_universe', 'related'];
  return hints.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || (a.released ?? '').localeCompare(b.released ?? '')).slice(0, 24);
}

/** Related titles for something found elsewhere: matched on Wikidata by its id or its title. */
export async function wikidataRelatedFor(m: Pick<MediaResult, 'title' | 'category' | 'identifiers' | 'released'>, ctx: Context): Promise<RelationHint[]> {
  let id = m.identifiers?.wikidata;
  if (!id) {
    const found = await searchIds(m.title, ctx);
    const ents = await entities(found.slice(0, 10), ctx);
    const want = m.title.toLowerCase();
    const year = m.released?.slice(0, 4);
    const match = found
      .map((f) => ents.get(f))
      .filter((e): e is Entity => !!e && e.label.toLowerCase() === want && categoryOf(e.claims) === m.category)
      .sort((a, b) => Number((firstDate(b.claims, 'P577', 'P580') ?? '').startsWith(year ?? '-')) - Number((firstDate(a.claims, 'P577', 'P580') ?? '').startsWith(year ?? '-')))[0];
    if (!match) return [];
    return wikidataRelations(match, ctx);
  }
  const me = (await entities([id], ctx)).get(id);
  return me ? wikidataRelations(me, ctx) : [];
}

export const wikidata: Provider = {
  id: 'wikidata',
  name: 'Wikidata',
  attribution: 'Data from Wikidata (CC0)',
  categories: ['movie', 'series', 'game', 'album', 'podcast'],
  browser: true,
  search: (q, ctx) => wikidataSearch(q.text, q.category, ctx),
  details: (id, ctx) => wikidataDetails(id, ctx),
};
