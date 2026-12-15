/**
 * A tiny hash router on top of the History API, so browser back, the
 * back gesture and reloads all work. Each history entry remembers its
 * scroll position, so returning puts you where you were.
 *
 *   #/                 the new home screen (energy + wall + filter ball)
 *   #/?types=...&genre=...&tag=...  home with filter ball state in the address
 *   #/library          the full searchable/editable library timeline
 *   #/item/<id>        one item
 *   #/item/<id>/edit   editing it
 *   #/deleted          Recently deleted
 *   #/settings         Settings
 *   #/missing          Everything missing a detail, to look through
 *   #/year             Your year
 *   #/shelf            Everything finished, as covers
 *   #/pile             Everything you want to try
 *   #/collections      Your collections (groups)
 *   #/universes        Everything joined up through links
 *   #/notebook         Every notebook page, to leaf through
 *   #/item/<id>/notebook[/<n>]  One item's notebook, at page n
 */
import { KINDS, type Kind } from './model';

export type Route =
  | { name: 'home'; types: Kind[]; genre: string | null; tag?: string }
  | { name: 'list' }
  | { name: 'item'; id: string; edit: boolean }
  | { name: 'notebook'; id: string; page: number }
  | { name: 'notebooks' }
  | { name: 'deleted' }
  | { name: 'settings' }
  | { name: 'missing' }
  | { name: 'year' }
  | { name: 'shelf' }
  | { name: 'pile' }
  | { name: 'collections' }
  | { name: 'universes' };

// Ids are UUIDs; anything else is treated as an unknown page.
const ITEM_RE = /^#\/item\/([0-9a-f-]{36})(\/edit)?$/i;

const NOTEBOOK_RE = /^#\/item\/([0-9a-f-]{36})\/notebook(?:\/(\d{1,3}))?$/i;

function parseHomeQuery(query: string): { types: Kind[]; genre: string | null; tag?: string } {
  const params = new URLSearchParams(query);
  const rawTypes = params.get('types') ?? '';
  const types = rawTypes
    .split(',')
    .map((t) => t.trim())
    .filter((t): t is Kind => (KINDS as readonly string[]).includes(t));
  const uniqueTypes = [...new Set(types)];
  const rawGenre = params.get('genre')?.trim() ?? '';
  const genre = rawGenre.length > 0 && rawGenre.length <= 40 ? rawGenre : null;
  const rawTag = params.get('tag')?.trim() ?? '';
  const tag = rawTag.length > 0 && rawTag.length <= 40 ? rawTag : undefined;
  return { types: uniqueTypes, genre, ...(tag ? { tag } : {}) };
}

export function parseHash(hash: string): Route {
  const nb = NOTEBOOK_RE.exec(hash);
  if (nb) return { name: 'notebook', id: nb[1]!.toLowerCase(), page: Math.max(0, Number(nb[2] ?? 1) - 1) };
  if (hash === '#/notebook') return { name: 'notebooks' };
  const m = ITEM_RE.exec(hash);
  if (m) return { name: 'item', id: m[1]!.toLowerCase(), edit: m[2] !== undefined };
  if (hash === '#/library') return { name: 'list' };
  if (hash === '#/deleted') return { name: 'deleted' };
  if (hash === '#/settings') return { name: 'settings' };
  if (hash === '#/missing') return { name: 'missing' };
  if (hash === '#/year') return { name: 'year' };
  if (hash === '#/shelf') return { name: 'shelf' };
  if (hash === '#/pile') return { name: 'pile' };
  if (hash === '#/collections') return { name: 'collections' };
  if (hash === '#/universes') return { name: 'universes' };
  const qIdx = hash.indexOf('?');
  const query = qIdx >= 0 ? hash.slice(qIdx + 1) : '';
  return { name: 'home', ...parseHomeQuery(query) };
}

export const routeHash = {
  home: (types: Kind[] = [], genre: string | null = null, tag: string | null = null) => {
    const params = new URLSearchParams();
    if (types.length > 0) params.set('types', types.join(','));
    if (genre) params.set('genre', genre);
    if (tag) params.set('tag', tag);
    const qs = params.toString();
    return qs ? `#/?${qs}` : '#/';
  },
  list: '#/library',
  item: (id: string) => `#/item/${id}`,
  edit: (id: string) => `#/item/${id}/edit`,
  deleted: '#/deleted',
  settings: '#/settings',
  missing: '#/missing',
  year: '#/year',
  shelf: '#/shelf',
  pile: '#/pile',
  collections: '#/collections',
  universes: '#/universes',
  notebooks: '#/notebook',
  /** n counts from 0; the address shows it from 1. */
  notebook: (id: string, n = 0) => (n > 0 ? `#/item/${id}/notebook/${n + 1}` : `#/item/${id}/notebook`),
};

interface EntryState {
  /** How many entries deep inside the app this one is (0 = first page loaded). */
  depth: number;
  scrollY?: number;
}

const current = (): EntryState => {
  const s = history.state as Partial<EntryState> | null;
  return { depth: typeof s?.depth === 'number' ? s.depth : 0, ...(typeof s?.scrollY === 'number' ? { scrollY: s.scrollY } : {}) };
};

export const router = $state<{ route: Route; /** Scroll to apply after the new page renders. */ scrollTo: number }>({
  route: { name: 'home', types: [], genre: null },
  scrollTo: 0,
});

export function startRouter(): () => void {
  history.replaceState(current(), '');
  router.route = parseHash(location.hash);
  const onPop = () => {
    router.route = parseHash(location.hash);
    router.scrollTo = current().scrollY ?? 0;
  };
  window.addEventListener('popstate', onPop);
  return () => window.removeEventListener('popstate', onPop);
}

/** Goes to a new page, remembering where we were on this one. */
export function navigate(hash: string, { replace = false } = {}): void {
  const here = current();
  if (replace) {
    history.replaceState({ depth: here.depth }, '', hash);
  } else {
    history.replaceState({ ...here, scrollY: window.scrollY }, '');
    history.pushState({ depth: here.depth + 1 }, '', hash);
  }
  router.route = parseHash(hash);
  router.scrollTo = 0;
}

/**
 * Like the back button, but never leaves the app: if this page was opened
 * directly (a reload or a shared link), go to `fallback` instead.
 */
export function goBack(fallback = routeHash.home()): void {
  if (current().depth > 0) history.back();
  else navigate(fallback, { replace: true });
}

const MAIN: readonly Route['name'][] = ['list', 'shelf', 'pile', 'collections', 'universes', 'notebooks'];

/**
 * Goes to one of the main places in the bottom bar. Moving between them
 * doesn't pile up history, so Back from any of them is home, in one step.
 */
export function goMain(hash: string): void {
  const to = parseHash(hash);
  if (to.name === router.route.name) {
    if (to.name === 'home' && location.hash !== hash && location.hash !== '') navigate(hash);
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  } else if (to.name === 'home') goHome();
  else navigate(hash, { replace: MAIN.includes(router.route.name) });
}

/**
 * Straight back to the home page, however many pages deep: unwinds the
 * app's own history so the device's back button doesn't replay the steps.
 */
export function goHome(): void {
  const depth = current().depth;
  if (depth <= 0) {
    navigate(routeHash.home(), { replace: true });
    return;
  }
  // If the first page of this visit wasn't home (a shared link), land on home anyway.
  window.addEventListener('popstate', () => {
    if (router.route.name !== 'home') navigate(routeHash.home(), { replace: true });
  }, { once: true });
  history.go(-depth);
}
