/**
 * One shape for every search result, whichever database it came from.
 * Providers turn their own responses into this; nothing else in the app
 * knows what Open Library, TMDB or IGDB responses look like.
 */
import type { ItemType } from '../model';

export const PROVIDER_IDS = [
  'openlibrary', 'googlebooks', 'tmdb', 'wikidata', 'igdb', 'itunes', 'listennotes', 'crossref', 'openalex', 'url', 'anilist',
] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** Identifiers kept so the same thing is recognised again (and not added twice). */
export const ID_KINDS = ['isbn', 'doi', 'imdb', 'wikidata', 'tmdb', 'igdb', 'itunes', 'openlibrary', 'googlebooks', 'openalex', 'listennotes', 'url'] as const;
export type IdKind = (typeof ID_KINDS)[number];
export type Identifiers = Partial<Record<IdKind, string>>;

/**
 * How two entries relate. "part_of" builds hierarchies: a volume of a book
 * series, a season of a show, an episode of a podcast, an expansion of a game.
 */
export const LINK_KINDS = [
  'part_of', 'has_part', 'sequel', 'prequel', 'adaptation_of', 'adapted_as', 'spinoff', 'same_universe', 'related',
] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export const LINK_LABELS: Record<LinkKind, string> = {
  part_of: 'Part of',
  has_part: 'Includes',
  sequel: 'Followed by',
  prequel: 'Follows',
  adaptation_of: 'Based on',
  adapted_as: 'Adapted as',
  spinoff: 'Spin-off',
  same_universe: 'Same universe',
  related: 'Related',
};

/** The other side of a link, so it reads right from both entries. */
export const INVERSE: Record<LinkKind, LinkKind> = {
  part_of: 'has_part',
  has_part: 'part_of',
  sequel: 'prequel',
  prequel: 'sequel',
  adaptation_of: 'adapted_as',
  adapted_as: 'adaptation_of',
  spinoff: 'related',
  same_universe: 'same_universe',
  related: 'related',
};

/** Something related to a result, possibly not in the library yet. */
export interface RelationHint {
  kind: LinkKind;
  title: string;
  category?: ItemType;
  provider?: ProviderId;
  providerId?: string;
  released?: string;
  coverUrl?: string;
  /** Seasons: how many episodes it has. */
  episodes?: number;
}

export interface MediaResult {
  /** provider:providerId, unique per result. */
  key: string;
  provider: ProviderId;
  providerId: string;
  /** Other databases that returned the same thing. */
  also?: { provider: ProviderId; providerId: string }[];
  category: ItemType;
  /** "Animated series", "Audiobook", "Journal article"… */
  subcategory?: string;
  title: string;
  altTitles?: string[];
  description?: string;
  /** Author, director, developer, host… */
  creator?: string;
  /** YYYY, YYYY-MM or YYYY-MM-DD. */
  released?: string;
  /** The database's own genres. */
  genres?: string[];
  /** The app's category, guessed from the genres. */
  genre?: string;
  publisher?: string;
  coverUrl?: string;
  /** Inline cover (URL imports), so no other site is contacted for it. */
  coverData?: string;
  url?: string;
  identifiers?: Identifiers;
  pages?: number;
  minutes?: number;
  episodes?: number;
  words?: number;
  audiobook?: boolean;
  /** Films and series: the source calls it animation. */
  animated?: boolean;
  /** Tags to start the item with ("anime", "manhwa"). */
  tags?: string[];
  relations?: RelationHint[];
}

export interface Query {
  text: string;
  /** Search one kind only; absent means everything. */
  category?: ItemType;
  /** Books that are manga, manhwa or manhua only. */
  manga?: boolean;
  /** Anime films and series only. */
  anime?: boolean;
  limit?: number;
}

export type Fetch = typeof fetch;

export interface Context {
  fetch: Fetch;
  /** API keys. Only ever present on the server. */
  env: Record<string, string | undefined>;
  signal?: AbortSignal;
  /** Server only: false when a host name points inside a private network. */
  resolveHost?: (host: string) => Promise<boolean>;
}

export interface Provider {
  id: ProviderId;
  name: string;
  /** Shown with results, as the provider's terms ask. */
  attribution: string;
  categories: readonly ItemType[];
  /** Environment variables it needs; it's skipped when any is missing. */
  needs?: readonly string[];
  /** Can be asked straight from the browser (no key, allows cross-site requests). */
  browser: boolean;
  search(q: Query, ctx: Context): Promise<MediaResult[]>;
  /** Full details for one result, including related titles where the database knows them. */
  details?(providerId: string, ctx: Context): Promise<MediaResult | null>;
}

export class SearchError extends Error {}
