/**
 * Categories for the shelf. A fixed starting list keeps AI and lookup
 * suggestions consistent; people can still type their own.
 */
export const GENRES = [
  'Fantasy', 'Romantasy', 'Science fiction', 'Mystery', 'Thriller', 'Crime', 'Horror', 'Romance', 'Dark romance',
  'Historical fiction', 'Literary fiction', 'Classics', 'Young adult', "Children's",
  'Comics', 'Manga', 'Poetry', 'Biography', 'History', 'Science', 'Philosophy', 'Self-help',
  'Business', 'Politics', 'Travel', 'Comedy', 'Drama', 'Action', 'Documentary',
] as const;

type Genre = (typeof GENRES)[number];

/** The quick-pick genres shown for each type, most likely first. */
const PILLS_BY_TYPE: Record<string, readonly Genre[]> = {
  book: ['Fantasy', 'Romantasy', 'Romance', 'Dark romance', 'Manga', 'Science fiction', 'Mystery', 'Thriller', 'Action', 'Literary fiction', 'Historical fiction', 'Classics', 'Young adult', 'Biography'],
  fanfiction: ['Romance', 'Dark romance', 'Romantasy', 'Fantasy', 'Drama', 'Comedy', 'Action', 'Science fiction', 'Horror', 'Young adult'],
  movie: ['Drama', 'Comedy', 'Action', 'Thriller', 'Horror', 'Science fiction', 'Romance', 'Fantasy', 'Documentary', 'Crime'],
  series: ['Drama', 'Comedy', 'Action', 'Crime', 'Thriller', 'Science fiction', 'Fantasy', 'Documentary', 'Romance', 'Horror', 'Mystery'],
  game: ['Action', 'Fantasy', 'Science fiction', 'Horror', 'Mystery', 'Comedy', 'Drama'],
  podcast: ['Comedy', 'Crime', 'History', 'Science', 'Politics', 'Business', 'Self-help', 'Philosophy', 'Action'],
  article: ['Science', 'Politics', 'Business', 'History', 'Philosophy', 'Self-help', 'Travel', 'Biography', 'Action'],
  course: ['Science', 'Business', 'History', 'Philosophy', 'Self-help', 'Politics', 'Action'],
};

/** Genres to offer as pills for a type (all types share the same list of names). */
export function genrePillsFor(type: string): readonly Genre[] {
  return PILLS_BY_TYPE[type] ?? GENRES.slice(0, 8);
}

/** Each genre's colour in the energy ball. */
export const GENRE_COLORS: Record<Genre, string> = {
  Fantasy: '#7c3aed',
  Romantasy: '#e0569b',
  'Science fiction': '#2563eb',
  Mystery: '#4f46e5',
  Thriller: '#dc2626',
  Crime: '#b91c1c',
  Horror: '#7a1030',
  Romance: '#fb7185',
  'Dark romance': '#9f1239',
  'Historical fiction': '#b45309',
  'Literary fiction': '#0d9488',
  Classics: '#d4a017',
  'Young adult': '#65c828',
  "Children's": '#f5c842',
  Comics: '#f97316',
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

export function loadCustomGenreList(): CustomGenre[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    const out: CustomGenre[] = [];
    for (const g of raw) {
      // Older saves kept only the name.
      if (typeof g === 'string' && g.trim()) out.push({ name: g.trim(), color: hashColor(g) });
      else if (g && typeof g === 'object' && typeof g.name === 'string' && g.name.trim()) {
        out.push({ name: g.name.trim(), color: typeof g.color === 'string' && HEX.test(g.color) ? g.color : hashColor(g.name) });
      }
    }
    return out.slice(0, 30);
  } catch {
    return [];
  }
}

export function loadCustomGenres(): string[] {
  return loadCustomGenreList().map((g) => g.name);
}

/** Remembers a genre of your own and its colour (a built-in genre is left alone). Returns the saved names. */
export function addCustomGenre(name: string, color?: string): string[] {
  const g = name.trim().slice(0, 40);
  const list = loadCustomGenreList();
  if (!g || GENRES.some((x) => x.toLowerCase() === g.toLowerCase())) return list.map((x) => x.name);
  const c = color && HEX.test(color) ? color : hashColor(g);
  const have = list.find((x) => x.name.toLowerCase() === g.toLowerCase());
  const next = have
    ? list.map((x) => (x === have && color ? { ...x, color: c } : x))
    : [{ name: g, color: c }, ...list].slice(0, 30);
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the genre is still set on this item.
  }
  return next.map((x) => x.name);
}

/** The colour of any genre: ours, yours, or a steady one picked from its name. */
export function genreColor(name: string, custom: CustomGenre[] = loadCustomGenreList()): string {
  const n = name.trim().toLowerCase();
  const own = custom.find((g) => g.name.toLowerCase() === n);
  if (own) return own.color;
  const built = (GENRES as readonly string[]).find((g) => g.toLowerCase() === n) as Genre | undefined;
  return built ? GENRE_COLORS[built] : hashColor(n);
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
  [/comic|graphic novel|manga/, 'Comics'],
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
  return [...GENRES, ...extra].find((g) => g.toLowerCase() === n) ?? guessGenre([n]);
}
