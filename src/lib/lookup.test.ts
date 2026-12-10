import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchCover, isAllowedCoverUrl, lookup, lookupWikidata, parseOpenLibrary, parseWikidataEntities, parseWikidataSearch, setLookupOn,
} from './lookup';

// A tiny in-memory localStorage for the on/off switch.
beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

const json = (data: unknown) => ({ ok: true, url: '', json: async () => data }) as unknown as Response;

describe('lookup is off by default', () => {
  it('sends nothing until turned on', async () => {
    const f = vi.fn();
    await expect(lookup('book', 'Dune', f)).rejects.toThrow('Lookup is off.');
    await expect(fetchCover('https://covers.openlibrary.org/b/id/1-M.jpg', f)).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
  });
});

describe('what is sent', () => {
  it('sends only the title to Open Library, without cookies or referrer', async () => {
    setLookupOn(true);
    const f = vi.fn(async () => json({ docs: [] }));
    await lookup('book', '  Dune  ', f as unknown as typeof fetch);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    const u = new URL(url);
    expect(u.origin).toBe('https://openlibrary.org');
    expect(u.searchParams.get('title')).toBe('Dune');
    expect([...u.searchParams.keys()].sort()).toEqual(['fields', 'limit', 'title']);
    expect(init.credentials).toBe('omit');
    expect(init.referrerPolicy).toBe('no-referrer');
  });

  it('gives a calm message when offline', async () => {
    setLookupOn(true);
    const f = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    await expect(lookup('book', 'Dune', f as unknown as typeof fetch)).rejects.toThrow("Lookup isn't available right now. You can still save.");
  });
});

describe('responses are untrusted', () => {
  it('keeps only well-formed Open Library fields', () => {
    const out = parseOpenLibrary({
      docs: [
        { title: 'Dune', author_name: ['Frank Herbert'], first_publish_year: 1965, cover_i: 12345 },
        { title: '<img src=x onerror=alert(1)>', cover_i: 'javascript:alert(1)', first_publish_year: '1965' },
        { title: 'x'.repeat(500) },
      { title: 'Hobbit', number_of_pages_median: 310, subject: ['Wizards', 'Fiction'] },
      { title: 'Weird', number_of_pages_median: -3, subject: 'nope' },
        { author_name: ['No title'] },
        null,
        'string',
      ],
    });
    expect(out).toEqual([
      { title: 'Dune', creator: 'Frank Herbert', year: 1965, coverUrl: 'https://covers.openlibrary.org/b/id/12345-M.jpg?default=false' },
      { title: '<img src=x onerror=alert(1)>' }, // kept as plain text; rendered as text
      { title: 'Hobbit', pages: 310, genre: 'Fantasy' },
      { title: 'Weird' },
    ]);
    expect(parseOpenLibrary({ docs: 'nope' })).toEqual([]);
    expect(parseOpenLibrary(null)).toEqual([]);
  });

  it('only accepts films of the right kind from Wikidata', () => {
    const claim = (id: string) => ({ mainsnak: { datavalue: { value: { id } } } });
    const data = {
      entities: {
        Q1: { labels: { en: { value: 'Arrival' } }, claims: {
          P31: [claim('Q11424')], P57: [claim('Q42')], P136: [claim('Q471839')],
          P577: [{ mainsnak: { datavalue: { value: { time: '+2016-09-01T00:00:00Z' } } } }],
          P2047: [{ mainsnak: { datavalue: { value: { amount: '+116', unit: 'http://www.wikidata.org/entity/Q7727' } } } }],
        } },
        Q2: { labels: { en: { value: 'Arrival (album)' } }, claims: { P31: [claim('Q482994')] } },
        Q3: { labels: { en: { value: 'Bad director' } }, claims: { P31: [claim('Q11424')], P57: [claim('../etc')] } },
        __proto__: { labels: { en: { value: 'evil' } } },
      },
    };
    expect(parseWikidataEntities(data, 'movie', ['Q1', 'Q2', 'Q3', '__proto__'])).toEqual([
      { id: 'Q1', type: 'movie', label: 'Arrival', directorIds: ['Q42'], genreIds: ['Q471839'], year: 2016, minutes: 116 },
      { id: 'Q3', type: 'movie', label: 'Bad director', directorIds: [], genreIds: [] },
    ]);
    // Without a type, each hit is sorted into its own kind: the album is kept as an album.
    const mixed = parseWikidataEntities(data, undefined, ['Q1', 'Q2']);
    expect(mixed.map((e) => [e.label, e.type])).toEqual([['Arrival', 'movie'], ['Arrival (album)', 'album']]);
    expect(parseWikidataSearch({ search: [{ id: 'Q1' }, { id: 'nope' }, {}] })).toEqual(['Q1']);
  });

  it('loads covers only from allowlisted HTTPS hosts', () => {
    expect(isAllowedCoverUrl('https://covers.openlibrary.org/b/id/1-M.jpg')).toBe(true);
    expect(isAllowedCoverUrl('https://ia800100.us.archive.org/x.jpg')).toBe(true);
    expect(isAllowedCoverUrl('http://covers.openlibrary.org/b/id/1-M.jpg')).toBe(false);
    expect(isAllowedCoverUrl('https://covers.openlibrary.org.evil.example/x.jpg')).toBe(false);
    expect(isAllowedCoverUrl('https://evilarchive.org/x.jpg')).toBe(false);
    expect(isAllowedCoverUrl('https://user:pw@covers.openlibrary.org/x.jpg')).toBe(false);
    expect(isAllowedCoverUrl('javascript:alert(1)')).toBe(false);
  });

  it('rejects covers that are not images or redirect elsewhere', async () => {
    setLookupOn(true);
    const res = (type: string, url = 'https://covers.openlibrary.org/b/id/1-M.jpg', size = 10) =>
      ({ ok: true, url, blob: async () => new Blob(['x'.repeat(size)], { type }) }) as unknown as Response;
    const ok = await fetchCover('https://covers.openlibrary.org/b/id/1-M.jpg', (async () => res('image/jpeg')) as unknown as typeof fetch);
    expect(ok.type).toBe('image/jpeg');
    for (const bad of [res('text/html'), res('image/svg+xml'), res('image/jpeg', 'https://evil.example/x.jpg'), res('image/jpeg', undefined, 3 * 1024 * 1024)]) {
      await expect(fetchCover('https://covers.openlibrary.org/b/id/1-M.jpg', (async () => bad) as unknown as typeof fetch)).rejects.toThrow();
    }
  });
});

describe('cartoons', () => {
  it('counts animated TV series and anime films as series and films', () => {
    const claim = (id: string) => ({ mainsnak: { datavalue: { value: { id } } } });
    const data = {
      entities: {
        Q1: { labels: { en: { value: 'Bluey' } }, claims: { P31: [claim('Q117467246')] } },
        Q2: { labels: { en: { value: 'Spirited Away' } }, claims: { P31: [claim('Q20650540')] } },
      },
    };
    expect(parseWikidataEntities(data, undefined, ['Q1', 'Q2']).map((e) => [e.label, e.type])).toEqual([
      ['Bluey', 'series'],
      ['Spirited Away', 'movie'],
    ]);
  });

  it('waits and tries once more when Wikidata asks to slow down', async () => {
    vi.useFakeTimers();
    setLookupOn(true);
    let calls = 0;
    const f = vi.fn(async () => {
      calls++;
      if (calls === 1) return { ok: false, status: 429, headers: new Headers({ 'Retry-After': '1' }) } as unknown as Response;
      return json({ search: [] });
    });
    const p = lookupWikidata('Bluey slow', f as unknown as typeof fetch);
    await vi.advanceTimersByTimeAsync(1100);
    await expect(p).resolves.toEqual([]);
    expect(f).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
