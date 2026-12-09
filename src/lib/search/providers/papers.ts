/** Articles and academic papers: Crossref and OpenAlex (no key needed; OpenAlex takes an optional one). */
import { arr, date, doiOf, getJSON, httpsUrl, longText, obj, result, strings, text } from '../clean';
import type { MediaResult, Provider } from '../types';

const SUB: Record<string, string> = {
  'journal-article': 'Journal article', 'proceedings-article': 'Conference paper', 'book-chapter': 'Book chapter',
  'posted-content': 'Preprint', preprint: 'Preprint', article: 'Article', review: 'Review', dissertation: 'Thesis',
  'report': 'Report', 'book': 'Book',
};

export function parseCrossref(data: unknown): MediaResult[] {
  const out: MediaResult[] = [];
  for (const x of arr(obj(obj(data).message).items).slice(0, 10)) {
    const r = obj(x);
    const doi = doiOf(r.DOI);
    const title = text(arr(r.title)[0], 300);
    if (!doi || !title) continue;
    const authors = arr(r.author).map(obj).map((a) => text([a.given, a.family].filter((p) => typeof p === 'string').join(' ')) ?? text(a.name)).filter(Boolean) as string[];
    out.push(result('crossref', doi, {
      category: 'article',
      subcategory: typeof r.type === 'string' ? SUB[r.type] : undefined,
      title: title.length > 200 ? `${title.slice(0, 199)}…` : title,
      description: longText(r.abstract),
      creator: authors.length > 3 ? `${authors.slice(0, 3).join(', ')} et al.` : authors.join(', ') || undefined,
      released: date(obj(r.issued)['date-parts']) ?? date(obj(r.published)['date-parts']),
      publisher: text(arr(r['container-title'])[0]) ?? text(r.publisher),
      genres: strings(r.subject, 5),
      url: `https://doi.org/${doi}`,
      identifiers: { doi },
    }));
  }
  return out;
}

export const crossref: Provider = {
  id: 'crossref',
  name: 'Crossref',
  attribution: 'Metadata from Crossref',
  categories: ['article'],
  browser: true,
  async search(q, ctx) {
    const doi = doiOf(q.text);
    if (doi) {
      const one = obj(await getJSON(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, ctx)).message;
      return parseCrossref({ message: { items: [one] } });
    }
    const params = new URLSearchParams({
      'query.bibliographic': q.text, rows: '8',
      select: 'DOI,title,author,issued,published,container-title,type,abstract,publisher,subject',
    });
    return parseCrossref(await getJSON(`https://api.crossref.org/works?${params}`, ctx));
  },
};

/** OpenAlex stores abstracts as word → positions; put the words back in order. */
export function abstractFrom(index: unknown): string | undefined {
  const words: string[] = [];
  for (const [w, places] of Object.entries(obj(index))) {
    for (const p of arr(places)) if (typeof p === 'number' && p >= 0 && p < 5000) words[p] = w;
  }
  return longText(words.filter(Boolean).join(' '));
}

export function parseOpenAlex(data: unknown): MediaResult[] {
  const out: MediaResult[] = [];
  for (const x of arr(obj(data).results).slice(0, 10)) {
    const r = obj(x);
    const id = typeof r.id === 'string' ? /\/(W\d{1,12})$/.exec(r.id)?.[1] : undefined;
    const title = text(r.display_name, 300);
    if (!id || !title) continue;
    const doi = doiOf(r.doi);
    const authors = strings(arr(r.authorships).map((a) => obj(obj(a).author).display_name), 4);
    out.push(result('openalex', id, {
      category: 'article',
      subcategory: typeof r.type === 'string' ? SUB[r.type] : undefined,
      title: title.length > 200 ? `${title.slice(0, 199)}…` : title,
      description: abstractFrom(r.abstract_inverted_index),
      creator: authors.length > 3 ? `${authors.slice(0, 3).join(', ')} et al.` : authors.join(', ') || undefined,
      released: date(r.publication_date) ?? date(r.publication_year),
      publisher: text(obj(obj(r.primary_location).source).display_name),
      url: doi ? `https://doi.org/${doi}` : httpsUrl(obj(r.primary_location).landing_page_url),
      identifiers: { openalex: id, ...(doi ? { doi } : {}) },
    }));
  }
  return out;
}

export const openAlex: Provider = {
  id: 'openalex',
  name: 'OpenAlex',
  attribution: 'Metadata from OpenAlex (CC0)',
  categories: ['article'],
  browser: true,
  async search(q, ctx) {
    const params = new URLSearchParams({
      search: q.text, 'per-page': '8',
      select: 'id,doi,display_name,publication_year,publication_date,authorships,primary_location,type,abstract_inverted_index',
      ...(ctx.env.OPENALEX_API_KEY ? { api_key: ctx.env.OPENALEX_API_KEY } : {}),
    });
    return parseOpenAlex(await getJSON(`https://api.openalex.org/works?${params}`, ctx));
  },
};
