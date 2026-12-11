/**
 * The browser side of search. Asks this site's search service (/api), which
 * holds the API keys and reaches every source. Where the app is hosted
 * without it (a plain static host, or the service is down), searches go
 * straight to the sources that need no key, so search still works.
 *
 * Nothing is sent unless suggestions are on (Settings → Lookup), and then
 * only what you type.
 */
import { isLookupOn } from '../lookup';
import type { ItemType } from '../model';
import { details, search, type SearchAnswer } from './service';
import { SearchError, type Context, type MediaResult } from './types';

const BROWSER_IMAGE_HOSTS = [/^covers\.openlibrary\.org$/, /^([a-z0-9-]+\.)*archive\.org$/, /^[a-z0-9-]+\.mzstatic\.com$/];
const MAX_COVER = 2 * 1024 * 1024;

type Mode = 'unknown' | 'server' | 'browser';
let mode: Mode = 'unknown';
let sourceList: { id: string; name: string; categories: ItemType[] }[] | null = null;

const browserCtx = (signal?: AbortSignal): Context => ({ fetch: (...a) => fetch(...a), env: {}, ...(signal ? { signal } : {}) });

function guard() {
  if (!isLookupOn()) throw new SearchError('Suggestions are off.');
}

/** JSON from our own service, or null when there's no service here. */
async function api<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  if (mode === 'browser') return null;
  let res: Response;
  try {
    res = await fetch(path, { signal, credentials: 'same-origin', headers: { Accept: 'application/json' } });
  } catch (e) {
    if (signal?.aborted) throw e;
    mode = 'browser';
    return null;
  }
  const isJson = (res.headers.get('content-type') ?? '').includes('application/json');
  if (!isJson) {
    // A static host answers with the app itself: no service here.
    mode = 'browser';
    return null;
  }
  mode = 'server';
  const body = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new SearchError(typeof body.error === 'string' ? body.error : 'Search had a problem.');
  return body;
}

/** Which sources are on, for the "results from" note. */
export async function sources(): Promise<{ id: string; name: string; categories: ItemType[] }[]> {
  if (sourceList) return sourceList;
  const r = await api<{ sources: { id: string; name: string; categories: ItemType[] }[] }>('/api/sources').catch(() => null);
  sourceList = r?.sources ?? [];
  return sourceList;
}

export interface SourceStatus {
  /** 'server': this app's search service answers; 'browser': no service here, only the free sources. */
  mode: 'server' | 'browser';
  on: { id: string; name: string; categories: ItemType[] }[];
  waiting: { id: string; name: string; categories: ItemType[]; needs: string[] }[];
}

/** For Settings: which sources are on and which wait for a key. Asked fresh each time. */
export async function sourceStatus(): Promise<SourceStatus> {
  const r = await api<{ sources: SourceStatus['on']; waiting?: SourceStatus['waiting'] }>('/api/sources').catch(() => null);
  if (!r) return { mode: 'browser', on: [], waiting: [] };
  return { mode: 'server', on: r.sources ?? [], waiting: (r.waiting ?? []).filter((w) => Array.isArray(w.needs)) };
}

export const linkImportAvailable = () => mode !== 'browser';

export async function searchAll(text: string, category: ItemType | 'manga' | 'anime' | null, signal?: AbortSignal): Promise<SearchAnswer> {
  guard();
  const qs = new URLSearchParams({ q: text, ...(category ? { type: category } : {}) });
  const viaServer = await api<SearchAnswer>(`/api/search?${qs}`, signal);
  if (viaServer) return viaServer;
  const cat = category === 'manga' ? { category: 'book' as const, manga: true } : category === 'anime' ? { anime: true } : category ? { category } : {};
  return search({ text: text.trim().slice(0, 200), ...cat, limit: 8 }, browserCtx(signal), 'browser');
}

export async function getDetails(r: MediaResult, signal?: AbortSignal): Promise<MediaResult | null> {
  guard();
  if (r.provider === 'url') return null;
  const qs = new URLSearchParams({
    provider: r.provider, id: r.providerId, type: r.category, title: r.title,
    ...(r.released ? { released: r.released } : {}), ...(r.identifiers?.wikidata ? { wikidata: r.identifiers.wikidata } : {}),
  });
  const viaServer = await api<{ result: MediaResult | null }>(`/api/details?${qs}`, signal);
  if (viaServer) return viaServer.result;
  return details(r, browserCtx(signal), 'browser');
}

/** Fan fiction, courses and other pages: title, author and summary from a link. */
export async function importFromLink(link: string, signal?: AbortSignal): Promise<MediaResult> {
  guard();
  const r = await api<{ result: MediaResult }>(`/api/link?${new URLSearchParams({ u: link.trim().slice(0, 1000) })}`, signal);
  if (!r) throw new SearchError("Adding from a link needs the search service, which isn't running here. You can still fill it in yourself.");
  return r.result;
}

function dataUrlToBlob(d: string): Blob | null {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(d);
  if (!m) return null;
  const bin = atob(m[2]!);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

/** The cover as an image stored on this device, or null when there isn't one. */
export async function coverFor(r: Pick<MediaResult, 'coverUrl' | 'coverData'>, small = false): Promise<Blob | null> {
  if (r.coverData) return dataUrlToBlob(r.coverData);
  if (!r.coverUrl || !isLookupOn()) return null;
  let url = r.coverUrl;
  if (small) url = url.replace('-M.jpg', '-S.jpg').replace('/400x400bb.jpg', '/200x200bb.jpg').replace('/w342/', '/w154/').replace('t_cover_big', 't_cover_small');
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    return null;
  }
  const direct = BROWSER_IMAGE_HOSTS.some((re) => re.test(host));
  const target = mode === 'server' || !direct ? `/api/image?${new URLSearchParams({ u: url })}` : url;
  if (!direct && mode === 'browser') return null;
  try {
    const res = await fetch(target, { credentials: target.startsWith('/') ? 'same-origin' : 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) return null;
    const blob = await res.blob();
    return /^image\/(jpeg|png|webp)$/.test(blob.type) && blob.size > 0 && blob.size <= MAX_COVER ? blob : null;
  } catch {
    return null;
  }
}
