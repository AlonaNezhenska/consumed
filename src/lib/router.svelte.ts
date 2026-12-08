/**
 * A tiny hash router on top of the History API, so browser back, the
 * back gesture and reloads all work. Each history entry remembers its
 * scroll position, so returning to the list puts you where you were.
 *
 *   #/                 the library
 *   #/item/<id>        one item
 *   #/item/<id>/edit   editing it
 *   #/deleted          Recently deleted
 *   #/settings         Settings
 *   #/year             Your year
 *   #/shelf            Everything finished, as covers
 */

export type Route =
  | { name: 'list' }
  | { name: 'item'; id: string; edit: boolean }
  | { name: 'deleted' }
  | { name: 'settings' }
  | { name: 'year' }
  | { name: 'shelf' };

// Ids are UUIDs; anything else is treated as an unknown page.
const ITEM_RE = /^#\/item\/([0-9a-f-]{36})(\/edit)?$/i;

export function parseHash(hash: string): Route {
  const m = ITEM_RE.exec(hash);
  if (m) return { name: 'item', id: m[1]!.toLowerCase(), edit: m[2] !== undefined };
  if (hash === '#/deleted') return { name: 'deleted' };
  if (hash === '#/settings') return { name: 'settings' };
  if (hash === '#/year') return { name: 'year' };
  if (hash === '#/shelf') return { name: 'shelf' };
  return { name: 'list' };
}

export const routeHash = {
  list: '#/',
  item: (id: string) => `#/item/${id}`,
  edit: (id: string) => `#/item/${id}/edit`,
  deleted: '#/deleted',
  settings: '#/settings',
  year: '#/year',
  shelf: '#/shelf',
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
  route: { name: 'list' },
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
export function goBack(fallback = routeHash.list): void {
  if (current().depth > 0) history.back();
  else navigate(fallback, { replace: true });
}
