/** Books: Open Library (no key) and Google Books (key optional, used from the server). */
import { guessGenre } from '../../genres';
import { arr, count, date, getJSON, httpsUrl, isbnOf, longText, obj, result, strings, text } from '../clean';
import type { MediaResult, Provider, Query } from '../types';

const isbnQuery = (q: string) => isbnOf(q.replace(/^isbn:?\s*/i, ''));

export function parseOpenLibrary(data: unknown): MediaResult[] {
  const out: MediaResult[] = [];
  for (const d of arr(obj(data).docs).slice(0, 10)) {
    const r = obj(d);
    const title = text(r.title);
    const key = typeof r.key === 'string' && /^\/works\/OL\d+W$/.test(r.key) ? r.key.slice(7) : undefined;
    if (!title || !key) continue;
    const subjects = strings(r.subject, 30, 100);
    const isbn = arr(r.isbn).map(isbnOf).find((x) => x && x.length === 13) ?? arr(r.isbn).map(isbnOf).find(Boolean);
    const cover = typeof r.cover_i === 'number' && Number.isInteger(r.cover_i) && r.cover_i > 0
      ? `https://covers.openlibrary.org/b/id/${r.cover_i}-M.jpg?default=false`
      : undefined;
    out.push(result('openlibrary', key, {
      category: 'book',
      title,
      altTitles: text(r.subtitle) ? [`${title}: ${text(r.subtitle)}`] : undefined,
      creator: strings(r.author_name, 3).join(', ') || undefined,
      released: date(r.first_publish_year),
      genres: subjects.slice(0, 6),
      genre: guessGenre(subjects),
      publisher: strings(r.publisher, 1)[0],
      coverUrl: cover,
      pages: count(r.number_of_pages_median, 100_000),
      url: `https://openlibrary.org/works/${key}`,
      identifiers: { openlibrary: key, ...(isbn ? { isbn } : {}) },
      relations: strings(r.series ?? r.series_name, 2).map((s) => ({ kind: 'part_of' as const, title: s, category: 'book' as const })),
    }));
  }
  return out;
}

export const openLibrary: Provider = {
  id: 'openlibrary',
  name: 'Open Library',
  attribution: 'Book data and covers from Open Library',
  categories: ['book'],
  browser: true,
  async search(q: Query, ctx) {
    const isbn = isbnQuery(q.text);
    const params = new URLSearchParams({
      ...(isbn ? { isbn } : { q: q.text }),
      fields: 'key,title,subtitle,author_name,first_publish_year,cover_i,number_of_pages_median,subject,isbn,publisher,series',
      limit: String(Math.min(10, q.limit ?? 8)),
    });
    return parseOpenLibrary(await getJSON(`https://openlibrary.org/search.json?${params}`, ctx));
  },
};

export function parseGoogleBooks(data: unknown): MediaResult[] {
  const out: MediaResult[] = [];
  for (const it of arr(obj(data).items).slice(0, 10)) {
    const r = obj(it);
    const id = typeof r.id === 'string' && /^[\w-]{4,20}$/.test(r.id) ? r.id : undefined;
    const v = obj(r.volumeInfo);
    const title = text(v.title);
    if (!id || !title) continue;
    const ids = arr(v.industryIdentifiers).map(obj);
    const isbn = isbnOf(ids.find((x) => x.type === 'ISBN_13')?.identifier) ?? isbnOf(ids.find((x) => x.type === 'ISBN_10')?.identifier);
    const cats = strings(v.categories, 6, 100);
    const thumb = httpsUrl(obj(v.imageLinks).thumbnail ?? obj(v.imageLinks).smallThumbnail);
    out.push(result('googlebooks', id, {
      category: 'book',
      title,
      altTitles: text(v.subtitle) ? [`${title}: ${text(v.subtitle)}`] : undefined,
      description: longText(v.description),
      creator: strings(v.authors, 3).join(', ') || undefined,
      released: date(v.publishedDate),
      genres: cats,
      genre: guessGenre(cats.flatMap((c) => c.split(/\s*\/\s*/))),
      publisher: text(v.publisher),
      coverUrl: thumb?.replace('&edge=curl', ''),
      pages: count(v.pageCount, 100_000),
      url: httpsUrl(v.infoLink),
      identifiers: { googlebooks: id, ...(isbn ? { isbn } : {}) },
    }));
  }
  return out;
}

export const googleBooks: Provider = {
  id: 'googlebooks',
  name: 'Google Books',
  attribution: 'Book data from Google Books',
  categories: ['book'],
  needs: ['GOOGLE_BOOKS_API_KEY'],
  browser: false,
  async search(q, ctx) {
    const isbn = isbnQuery(q.text);
    const params = new URLSearchParams({
      q: isbn ? `isbn:${isbn}` : q.text,
      maxResults: String(Math.min(10, q.limit ?? 8)),
      printType: 'books',
      key: ctx.env.GOOGLE_BOOKS_API_KEY ?? '',
    });
    return parseGoogleBooks(await getJSON(`https://www.googleapis.com/books/v1/volumes?${params}`, ctx));
  },
};
