/** Video games: IGDB. Needs IGDB_CLIENT_ID and IGDB_CLIENT_SECRET (a Twitch app), so it only runs on the server. */
import { guessGenre } from '../../genres';
import { arr, count, date, getJSON, httpsUrl, longText, obj, result, strings, text } from '../clean';
import { SearchError, type Context, type LinkKind, type MediaResult, type Provider, type RelationHint } from '../types';

const FIELDS = [
  'name', 'alternative_names.name', 'cover.image_id', 'first_release_date', 'summary', 'genres.name', 'themes.name',
  'involved_companies.company.name', 'involved_companies.developer', 'involved_companies.publisher', 'url', 'category',
].join(',');
const RELATED = [
  'expansions.name', 'expansions.first_release_date', 'expansions.cover.image_id',
  'dlcs.name', 'dlcs.first_release_date', 'parent_game.name', 'parent_game.first_release_date',
  'remakes.name', 'remasters.name', 'collections.name', 'collections.games.name', 'collections.games.first_release_date',
  'franchises.games.name', 'franchises.games.first_release_date',
].join(',');

const cover = (c: unknown) => {
  const id = obj(c).image_id;
  return typeof id === 'string' && /^\w{4,40}$/.test(id) ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${id}.jpg` : undefined;
};

let token: { value: string; until: number } | null = null;
async function auth(ctx: Context): Promise<string> {
  if (token && token.until > Date.now()) return token.value;
  const qs = new URLSearchParams({
    client_id: ctx.env.IGDB_CLIENT_ID ?? '', client_secret: ctx.env.IGDB_CLIENT_SECRET ?? '', grant_type: 'client_credentials',
  });
  const r = obj(await getJSON(`https://id.twitch.tv/oauth2/token?${qs}`, ctx, { method: 'POST' }));
  const value = typeof r.access_token === 'string' && /^\w{10,100}$/.test(r.access_token) ? r.access_token : undefined;
  if (!value) throw new SearchError('IGDB sign-in failed');
  token = { value, until: Date.now() + Math.max(60, (count(r.expires_in, 1e9) ?? 3600) - 120) * 1000 };
  return value;
}

async function query(body: string, ctx: Context): Promise<unknown> {
  return getJSON('https://api.igdb.com/v4/games', ctx, {
    method: 'POST',
    body,
    headers: { 'Client-ID': ctx.env.IGDB_CLIENT_ID ?? '', Authorization: `Bearer ${await auth(ctx)}`, 'Content-Type': 'text/plain' },
  });
}

export function parseIgdbGame(g: Record<string, unknown>): MediaResult | null {
  const id = count(g.id, 1e10);
  const title = text(g.name);
  if (!id || !title) return null;
  const companies = arr(g.involved_companies).map(obj);
  const dev = strings(companies.filter((c) => c.developer).map((c) => obj(c.company).name), 2);
  const pub = strings(companies.filter((c) => c.publisher).map((c) => obj(c.company).name), 1);
  const genres = strings([...arr(g.genres), ...arr(g.themes)].map((x) => obj(x).name), 8);
  const relations: RelationHint[] = [];
  const hint = (x: unknown, kind: LinkKind) => {
    const r = obj(x);
    const t = text(r.name);
    const rid = count(r.id, 1e10);
    if (t && rid && rid !== id && !relations.some((h) => h.providerId === String(rid))) {
      relations.push({ kind, title: t, category: 'game', provider: 'igdb', providerId: String(rid), ...(date(r.first_release_date) ? { released: date(r.first_release_date) } : {}), ...(cover(r.cover) ? { coverUrl: cover(r.cover) } : {}) });
    }
  };
  hint(g.parent_game, 'part_of');
  for (const x of arr(g.expansions)) hint(x, 'has_part');
  for (const x of arr(g.dlcs)) hint(x, 'has_part');
  for (const x of arr(g.remakes)) hint(x, 'related');
  for (const x of arr(g.remasters)) hint(x, 'related');
  const mine = date(g.first_release_date) ?? '';
  for (const c of arr(g.collections)) for (const x of arr(obj(c).games).slice(0, 20)) {
    const d = date(obj(x).first_release_date) ?? '';
    hint(x, d && mine ? (d < mine ? 'prequel' : 'sequel') : 'same_universe');
  }
  for (const f of arr(g.franchises)) for (const x of arr(obj(f).games).slice(0, 20)) hint(x, 'same_universe');
  return result('igdb', String(id), {
    category: 'game',
    subcategory: g.category === 1 || g.category === 2 ? 'Expansion' : undefined,
    title,
    altTitles: strings(arr(g.alternative_names).map((a) => obj(a).name), 3),
    description: longText(g.summary),
    creator: dev.join(', ') || undefined,
    publisher: pub[0],
    released: date(g.first_release_date),
    genres,
    genre: guessGenre(genres),
    coverUrl: cover(g.cover),
    url: httpsUrl(g.url),
    identifiers: { igdb: String(id) },
    relations: relations.slice(0, 30),
  });
}

export const igdb: Provider = {
  id: 'igdb',
  name: 'IGDB',
  attribution: 'Game data from IGDB.com',
  categories: ['game'],
  needs: ['IGDB_CLIENT_ID', 'IGDB_CLIENT_SECRET'],
  browser: false,
  async search(q, ctx) {
    const safe = q.text.replace(/["\\]/g, ' ').slice(0, 100);
    const data = await query(`search "${safe}"; fields ${FIELDS}; limit ${Math.min(10, q.limit ?? 8)};`, ctx);
    return arr(data).map((g) => parseIgdbGame(obj(g))).filter((m): m is MediaResult => !!m);
  },
  async details(id, ctx) {
    if (!/^\d{1,10}$/.test(id)) return null;
    const data = await query(`fields ${FIELDS},${RELATED}; where id = ${id};`, ctx);
    const g = arr(data)[0];
    return g ? parseIgdbGame(obj(g)) : null;
  },
};
