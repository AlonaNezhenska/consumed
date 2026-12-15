import { touchShared } from './sharedAt';

/**
 * Genres and subgenres. A genre has a shelf and a colour; a subgenre stands
 * inside its genre's shelf, in a shade of that colour.
 *
 * An item keeps one name in `genre`: either a genre ("Science fiction") or a
 * subgenre ("Cyberpunk"). Which genre a subgenre belongs to is looked up here,
 * so saved libraries, backups and older copies of the app all keep working.
 */
export const GENRES = [
  'Fantasy', 'Science fiction', 'Mystery', 'Thriller', 'Crime', 'Horror', 'Romance',
  'Historical fiction', 'Literary fiction', 'Classics', 'Young adult', "Children's",
  'Manga', 'Poetry', 'Biography', 'History', 'Science', 'Philosophy', 'Self-help',
  'Business', 'Politics', 'Travel', 'Comedy', 'Drama', 'Action', 'Documentary',
] as const;

/** Subgenres, under the genre they belong to. */
export const SUBGENRES = {
  Fantasy: ['Romantasy', 'Epic fantasy', 'Dark fantasy', 'Urban fantasy', 'Cozy fantasy', 'Portal fantasy', 'Fairy-tale retelling'],
  'Science fiction': ['Cyberpunk', 'Dystopian', 'Space opera', 'Post-apocalyptic', 'Time travel', 'Hard science fiction', 'Steampunk', 'First contact'],
  Mystery: ['Cozy mystery', 'Detective', 'Locked-room mystery'],
  Thriller: ['Psychological thriller', 'Spy thriller', 'Legal thriller', 'Techno-thriller'],
  Crime: ['True crime', 'Noir', 'Heist', 'Gangster'],
  Horror: ['Psychological horror', 'Gothic horror', 'Supernatural horror', 'Cosmic horror', 'Body horror', 'Folk horror', 'Slasher'],
  Romance: ['Dark romance', 'Contemporary romance', 'Historical romance', 'Paranormal romance', 'Romantic comedy'],
  'Historical fiction': ['War fiction', 'Alternate history'],
  'Literary fiction': ['Magical realism', 'Coming of age'],
  Biography: ['Memoir'],
  History: ['Ancient history', 'Military history'],
  Science: ['Psychology', 'Nature', 'Physics', 'Medicine'],
  'Self-help': ['Productivity', 'Wellbeing'],
  Comedy: ['Satire', 'Sitcom', 'Dark comedy', 'Stand-up'],
  Drama: ['Period drama', 'Family drama', 'Medical drama', 'Legal drama'],
  Action: ['Superhero', 'Martial arts', 'Adventure', 'Western'],
} as const satisfies Partial<Record<(typeof GENRES)[number], readonly string[]>>;

/** Every built-in name, genres first. */
export const ALL_GENRES: readonly string[] = [...GENRES, ...Object.values(SUBGENRES).flat()];

/** Other spellings people type. */
const ALIASES: Record<string, string> = {
  'sci-fi': 'Science fiction', scifi: 'Science fiction', 'sci fi': 'Science fiction', sf: 'Science fiction',
  ya: 'Young adult', 'rom-com': 'Romantic comedy', romcom: 'Romantic comedy', isekai: 'Portal fantasy', dystopia: 'Dystopian',
  'high fantasy': 'Epic fantasy', gothic: 'Gothic horror', whodunit: 'Detective', autobiography: 'Memoir', superheroes: 'Superhero',
  'post apocalyptic': 'Post-apocalyptic', lovecraftian: 'Cosmic horror', humour: 'Comedy', humor: 'Comedy',
};

type Genre = (typeof GENRES)[number];

/** The quick-pick genres shown for each type, most likely first. */
const PILLS_BY_TYPE: Record<string, readonly string[]> = {
  book: ['Fantasy', 'Romance', 'Romantasy', 'Dark romance', 'Science fiction', 'Mystery', 'Thriller', 'Action', 'Literary fiction', 'Historical fiction', 'Classics', 'Young adult', 'Biography'],
  fanfiction: ['Romance', 'Dark romance', 'Romantasy', 'Fantasy', 'Drama', 'Comedy', 'Action', 'Science fiction', 'Horror', 'Young adult'],
  manga: ['Fantasy', 'Action', 'Romance', 'Comedy', 'Horror', 'Drama', 'Science fiction', 'Mystery'],
  anime: ['Fantasy', 'Action', 'Comedy', 'Science fiction', 'Romance', 'Drama', 'Horror', 'Mystery'],
  movie: ['Drama', 'Comedy', 'Action', 'Thriller', 'Horror', 'Science fiction', 'Romance', 'Fantasy', 'Documentary', 'Crime'],
  series: ['Drama', 'Comedy', 'Action', 'Crime', 'Thriller', 'Science fiction', 'Fantasy', 'Documentary', 'Romance', 'Horror', 'Mystery'],
  game: ['Action', 'Fantasy', 'Science fiction', 'Horror', 'Mystery', 'Comedy', 'Drama'],
  podcast: ['Comedy', 'Crime', 'History', 'Science', 'Politics', 'Business', 'Self-help', 'Philosophy', 'Action'],
  article: ['Science', 'Politics', 'Business', 'History', 'Philosophy', 'Self-help', 'Travel', 'Biography', 'Action'],
  course: ['Science', 'Business', 'History', 'Philosophy', 'Self-help', 'Politics', 'Action'],
};

/** Genres to suggest for a type, most likely first. */
export function genrePillsFor(type: string): readonly string[] {
  return PILLS_BY_TYPE[type] ?? GENRES.slice(0, 8);
}

/** Each genre's colour, the same on the shelf, in the filter ball and in the energy. */
export const GENRE_COLORS: Record<Genre, string> = {
  Fantasy: '#7c3aed',
  'Science fiction': '#2563eb',
  Mystery: '#4f46e5',
  Thriller: '#dc2626',
  Crime: '#b91c1c',
  Horror: '#7a1030',
  Romance: '#fb7185',
  'Historical fiction': '#b45309',
  'Literary fiction': '#0d9488',
  Classics: '#d4a017',
  'Young adult': '#65c828',
  "Children's": '#f5c842',
  Manga: '#f472b6',
  Poetry: '#a78bfa',
  Biography: '#f4a261',
  History: '#a16207',
  Science: '#06b6d4',
  Philosophy: '#64748b',
  'Self-help': '#84cc16',
  Business: '#0ea5e9',
  Politics: '#ef4444',
  Travel: '#14b8a6',
  Comedy: '#facc15',
  Drama: '#c026d3',
  Action: '#ea580c',
  Documentary: '#78716c',
};

/** Colours offered when you add a genre of your own. */
export const OWN_GENRE_SWATCHES = ['#e0569b', '#7c3aed', '#2563eb', '#14b8a6', '#65c828', '#facc15', '#f97316', '#dc2626', '#1f2937', '#f5ebd6'];

export interface CustomGenre {
  name: string;
  color: string;
  /** Set when it's a subgenre: the genre whose shelf it stands on. */
  parent?: string;
}

// Genres people add themselves, kept on this device so they show up as pills next time.
const CUSTOM_KEY = 'consumed:custom-genres';
const HEX = /^#[0-9a-f]{6}$/i;

/** A steady colour for a name we have no colour for. */
function hashColor(name: string): string {
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return OWN_GENRE_SWATCHES[h % (OWN_GENRE_SWATCHES.length - 2)]!;
}

export const MAX_CUSTOM = 100;

/** One genre of your own, checked (from storage, a backup or another device). */
export function cleanCustom(raw: unknown): CustomGenre | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as Record<string, unknown>;
  const name = typeof g.name === 'string' ? g.name.trim().slice(0, 40) : '';
  if (!name) return null;
  const parent = typeof g.parent === 'string' ? g.parent.trim().slice(0, 40) : '';
  return {
    name,
    color: typeof g.color === 'string' && HEX.test(g.color) ? g.color : hashColor(name),
    ...(parent && parent.toLowerCase() !== name.toLowerCase() ? { parent } : {}),
  };
}

export function saveCustomGenreList(list: readonly CustomGenre[]): void {
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(list.slice(0, MAX_CUSTOM)));
  } catch {
    // Storage full or blocked: the genre is still set on the items themselves.
  }
}

let cache: { raw: string | null; list: CustomGenre[] } = { raw: null, list: [] };

/** Your own genres. Read often (every card asks for a colour), so kept until they change. */
export function loadCustomGenreList(): CustomGenre[] {
  let text: string | null = null;
  try {
    text = localStorage.getItem(CUSTOM_KEY);
  } catch {
    return [];
  }
  if (text !== cache.raw) cache = { raw: text, list: parseCustom(text) };
  return [...cache.list];
}

function parseCustom(text: string | null): CustomGenre[] {
  try {
    const raw: unknown = JSON.parse(text ?? '[]');
    if (!Array.isArray(raw)) return [];
    // Older saves kept only the name.
    return raw.map((g) => cleanCustom(typeof g === 'string' ? { name: g } : g)).filter((g): g is CustomGenre => !!g).slice(0, MAX_CUSTOM);
  } catch {
    return [];
  }
}

export function loadCustomGenres(): string[] {
  return loadCustomGenreList().map((g) => g.name);
}

/**
 * Remembers a genre or subgenre of your own (a built-in one is left alone).
 * With `parent` it's a subgenre and stands on that genre's shelf. Returns the saved names.
 */
export function addCustomGenre(name: string, color?: string, parent?: string): string[] {
  const g = name.trim().slice(0, 40);
  const list = loadCustomGenreList();
  if (!g || ALL_GENRES.some((x) => same(x, g))) return list.map((x) => x.name);
  const have = list.find((x) => same(x.name, g));
  const made = cleanCustom({ name: have?.name ?? g, color: color ?? have?.color, parent: parent ?? have?.parent })!;
  const next = have ? list.map((x) => (x === have ? made : x)) : [made, ...list];
  saveCustomGenreList(next);
  touchShared();
  return next.slice(0, MAX_CUSTOM).map((x) => x.name);
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const PARENT = new Map<string, Genre>(
  Object.entries(SUBGENRES).flatMap(([g, subs]) => subs.map((s): [string, Genre] => [s.toLowerCase(), g as Genre])),
);

/** The genre a name belongs to: a subgenre's genre, or the name itself. */
export function mainGenre(name: string, custom: readonly CustomGenre[] = loadCustomGenreList()): string {
  const n = name.trim();
  const built = PARENT.get(n.toLowerCase());
  if (built) return built;
  const known = GENRES.find((g) => same(g, n));
  if (known) return known;
  const own = custom.find((g) => same(g.name, n));
  if (!own?.parent) return own?.name ?? n;
  // A subgenre of a subgenre still stands on the genre's shelf.
  return PARENT.get(own.parent.toLowerCase()) ?? GENRES.find((g) => same(g, own.parent!)) ?? own.parent;
}

/** The subgenre part of a name, or undefined when it's a genre. */
export function subgenreOf(name: string, custom: readonly CustomGenre[] = loadCustomGenreList()): string | undefined {
  const main = mainGenre(name, custom);
  return same(main, name) ? undefined : name.trim();
}

/** Subgenres offered under a genre: ours, then yours. */
export function subgenresFor(genre: string, custom: readonly CustomGenre[] = loadCustomGenreList()): string[] {
  const key = GENRES.find((g) => same(g, genre));
  const built: readonly string[] = (key && (SUBGENRES as Partial<Record<Genre, readonly string[]>>)[key]) || [];
  return [...built, ...custom.filter((g) => g.parent && same(g.parent, genre) && !built.some((b) => same(b, g.name))).map((g) => g.name)];
}

/** "Science fiction › Cyberpunk", or just "Horror". */
export function genreLabel(name: string, custom?: readonly CustomGenre[]): string {
  const sub = subgenreOf(name, custom);
  return sub ? `${mainGenre(name, custom)} › ${sub}` : name;
}

/** Does something with this genre belong under the chosen one? A genre includes its subgenres. */
export function inGenre(itemGenre: string | undefined, chosen: string, custom?: readonly CustomGenre[]): boolean {
  if (!itemGenre?.trim()) return false;
  return same(itemGenre, chosen) || same(mainGenre(itemGenre, custom), chosen);
}

// --- Colours ---------------------------------------------------------------

/** Lighter and darker in turn, so neighbours are easy to tell apart. */
const SHADES = [0.42, -0.34, 0.62, -0.52, 0.24, -0.2, 0.74, -0.62];

function mix(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16);
  const to = by > 0 ? 255 : 0;
  const k = Math.abs(by);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (to - c) * k));
  return `#${ch.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/** Black or white text, whichever reads better on a colour. */
export function inkOn(hex: string): '#141414' | '#ffffff' {
  const n = parseInt(hex.slice(1, 7), 16);
  const lin = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.057 ? '#ffffff' : '#141414';
}

/** The colour of any genre: ours, yours, a subgenre's shade, or a steady one picked from its name. */
export function genreColor(name: string, custom: readonly CustomGenre[] = loadCustomGenreList()): string {
  const n = name.trim();
  const main = mainGenre(n, custom);
  if (!same(main, n)) {
    const i = subgenresFor(main, custom).findIndex((s) => same(s, n));
    return mix(genreColor(main, custom), SHADES[Math.max(0, i) % SHADES.length]!);
  }
  const own = custom.find((g) => same(g.name, n));
  if (own) return own.color;
  const built = GENRES.find((g) => same(g, n));
  return built ? GENRE_COLORS[built] : hashColor(n);
}

// --- Finding one -----------------------------------------------------------

/**
 * Genres and subgenres matching what's typed: names that start with it first,
 * then anything containing it, then everything under a genre that matches.
 */
export function searchGenres(query: string, custom: readonly CustomGenre[] = loadCustomGenreList(), max = 8): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const names = [
    ...GENRES.filter((g) => g !== 'Manga'),
    ...custom.filter((c) => !c.parent).map((c) => c.name),
    ...ALL_GENRES.slice(GENRES.length),
    ...custom.filter((c) => c.parent).map((c) => c.name),
  ];
  const alias = Object.entries(ALIASES).filter(([a]) => a.startsWith(q)).map(([, g]) => g);
  const starts = names.filter((g) => g.toLowerCase().startsWith(q));
  const has = names.filter((g) => g.toLowerCase().includes(q));
  const under = starts.flatMap((g) => subgenresFor(g, custom));
  return [...new Set([...alias, ...starts, ...has, ...under])].slice(0, max);
}

/** Keywords (lower case, matched inside subject names) → category. First match wins. */
const RULES: [RegExp, string][] = [
  [/science fiction|sci-fi|space opera|dystopi|cyberpunk/, 'Science fiction'],
  [/romantasy|romantic fantasy|fantasy romance/, 'Romantasy'],
  [/fantasy|wizard|magic|dragons/, 'Fantasy'],
  [/horror|vampire|ghost/, 'Horror'],
  [/thriller|suspense|spy/, 'Thriller'],
  [/detective|mystery|mysteries/, 'Mystery'],
  [/crime|heist|gangster/, 'Crime'],
  [/dark romance/, 'Dark romance'],
  [/romance|love stor/, 'Romance'],
  [/young adult|juvenile fiction|teen/, 'Young adult'],
  [/children|picture book|juvenile/, "Children's"],
  [/poetry|poems/, 'Poetry'],
  [/biograph|autobiograph|memoir/, 'Biography'],
  [/historical fiction|historical novel/, 'Historical fiction'],
  [/history|historical/, 'History'],
  [/philosoph/, 'Philosophy'],
  [/self-help|self help|personal development|psychology/, 'Self-help'],
  [/business|economics|management|finance/, 'Business'],
  [/politic|government/, 'Politics'],
  [/travel/, 'Travel'],
  [/science|physics|biology|mathematics|astronomy|chemistry/, 'Science'],
  [/documentary/, 'Documentary'],
  [/comedy|humou?r|sitcom/, 'Comedy'],
  [/action|adventure|martial arts|superhero/, 'Action'],
  [/drama/, 'Drama'],
  [/classic/, 'Classics'],
  // Only when a source says literary. A bare "Fiction" (Google Books says that for most novels) tells us nothing.
  [/literary/, 'Literary fiction'],
];

/** Animated (cartoons, anime, stop-motion…) is how it's made, not a genre: it's a mark of its own. */
export const isAnimated = (names: readonly string[]) => names.some((n) => /\banimat(ed|ion)\b|\banime\b|\bcartoons?\b|stop[- ]motion/i.test(n));

const ruleFor = (s: string) => RULES.find(([re]) => re.test(s))?.[1];

/**
 * Picks the main category from subject or genre names.
 * A short list (TMDB, IGDB, iTunes: a handful of genres, main one first) keeps its order,
 * so Heat (Action, Crime, Drama, Thriller) is Action. A long subject list (Open Library)
 * has no order, so the most telling category wins, e.g. Romantasy over Romance.
 */
export function guessGenre(subjects: string[]): string | undefined {
  const main = guessMain(subjects);
  // A source that also says which kind ("Cyberpunk") gets the subgenre.
  const text = subjects.slice(0, 30).map((s) => s.toLowerCase());
  const sub = SUB_RULES.find(([re, s]) => (!main || PARENT.get(s.toLowerCase()) === main) && text.some((t) => re.test(t)));
  return sub?.[1] ?? main;
}

/** Only wordings that can't mean anything else. */
const SUB_RULES: [RegExp, string][] = [
  [/romantasy/, 'Romantasy'], [/dark romance/, 'Dark romance'],
  [/cyberpunk/, 'Cyberpunk'], [/dystopi/, 'Dystopian'], [/space opera/, 'Space opera'], [/post-?apocalyp/, 'Post-apocalyptic'], [/time travel/, 'Time travel'], [/steampunk/, 'Steampunk'],
  [/(epic|high) fantasy/, 'Epic fantasy'], [/dark fantasy/, 'Dark fantasy'], [/urban fantasy/, 'Urban fantasy'], [/isekai/, 'Portal fantasy'],
  [/psychological horror/, 'Psychological horror'], [/gothic (horror|fiction)/, 'Gothic horror'], [/cosmic horror|lovecraft/, 'Cosmic horror'], [/body horror/, 'Body horror'], [/folk horror/, 'Folk horror'], [/\bslasher/, 'Slasher'],
  [/psychological thriller/, 'Psychological thriller'], [/spy (thriller|stories|fiction)|espionage/, 'Spy thriller'], [/legal (thriller|stories)/, 'Legal thriller'],
  [/true crime/, 'True crime'], [/\bnoir\b/, 'Noir'], [/\bheist/, 'Heist'], [/co[sz]y myster/, 'Cozy mystery'],
  [/romantic comed|rom-?com/, 'Romantic comedy'], [/paranormal romance/, 'Paranormal romance'], [/historical romance/, 'Historical romance'], [/contemporary romance/, 'Contemporary romance'],
  [/magical? realism/, 'Magical realism'], [/\bmemoirs?\b/, 'Memoir'], [/\bsitcom/, 'Sitcom'], [/\bsatir/, 'Satire'], [/superhero/, 'Superhero'], [/martial arts/, 'Martial arts'],
];

function guessMain(subjects: string[]): string | undefined {
  const text = subjects.slice(0, 30).map((s) => s.toLowerCase());
  if (text.length <= SHORT_LIST) {
    for (const s of text) {
      const g = ruleFor(s);
      if (g) return g;
    }
    return undefined;
  }
  for (const [re, genre] of RULES) if (text.some((s) => re.test(s))) return genre;
  return undefined;
}
const SHORT_LIST = 6;

/** Matches a suggested name to the list (any case), so "sci-fi" style drift is caught. */
export function canonicalGenre(name: string, extra: string[] = []): string | undefined {
  const n = name.trim().toLowerCase();
  if (!n) return undefined;
  return [...ALL_GENRES, ...extra].find((g) => g.toLowerCase() === n) ?? ALIASES[n] ?? guessGenre([n]);
}
