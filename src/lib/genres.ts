/**
 * Categories for the shelf. A fixed starting list keeps AI and lookup
 * suggestions consistent; people can still type their own.
 */
export const GENRES = [
  'Fantasy', 'Romantasy', 'Science fiction', 'Mystery', 'Thriller', 'Crime', 'Horror', 'Romance', 'Dark romance',
  'Historical fiction', 'Literary fiction', 'Classics', 'Young adult', "Children's",
  'Comics', 'Poetry', 'Biography', 'History', 'Science', 'Philosophy', 'Self-help',
  'Business', 'Politics', 'Travel', 'Comedy', 'Drama', 'Action', 'Animation', 'Documentary',
] as const;

type Genre = (typeof GENRES)[number];

/** The quick-pick genres shown for each type, most likely first. */
const PILLS_BY_TYPE: Record<string, readonly Genre[]> = {
  book: ['Fantasy', 'Romantasy', 'Romance', 'Dark romance', 'Science fiction', 'Mystery', 'Thriller', 'Literary fiction', 'Historical fiction', 'Classics', 'Young adult', 'Biography'],
  fanfiction: ['Romance', 'Dark romance', 'Romantasy', 'Fantasy', 'Drama', 'Comedy', 'Action', 'Science fiction', 'Horror', 'Young adult'],
  movie: ['Drama', 'Comedy', 'Action', 'Thriller', 'Horror', 'Science fiction', 'Romance', 'Animation', 'Documentary', 'Crime'],
  series: ['Drama', 'Comedy', 'Crime', 'Thriller', 'Science fiction', 'Fantasy', 'Animation', 'Documentary', 'Romance', 'Horror'],
  game: ['Action', 'Fantasy', 'Science fiction', 'Horror', 'Mystery', 'Comedy', 'Drama'],
  podcast: ['Comedy', 'Crime', 'History', 'Science', 'Politics', 'Business', 'Self-help', 'Philosophy'],
  article: ['Science', 'Politics', 'Business', 'History', 'Philosophy', 'Self-help', 'Travel', 'Biography'],
  course: ['Science', 'Business', 'History', 'Philosophy', 'Self-help', 'Politics'],
};

/** Genres to offer as pills for a type (all types share the same list of names). */
export function genrePillsFor(type: string): readonly Genre[] {
  return PILLS_BY_TYPE[type] ?? GENRES.slice(0, 8);
}

// Genres people add themselves, kept on this device so they show up as pills next time.
const CUSTOM_KEY = 'consumed:custom-genres';

export function loadCustomGenres(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((g): g is string => typeof g === 'string' && g.trim().length > 0).slice(0, 30) : [];
  } catch {
    return [];
  }
}

/** Remembers a genre of your own (unless it is already one of ours). Returns the saved list. */
export function addCustomGenre(name: string): string[] {
  const g = name.trim().slice(0, 40);
  const list = loadCustomGenres();
  if (!g) return list;
  const known = [...GENRES, ...list].some((x) => x.toLowerCase() === g.toLowerCase());
  if (known) return list;
  const next = [g, ...list].slice(0, 30);
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the genre is still set on this item.
  }
  return next;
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
  [/animated|animation|anime/, 'Animation'],
  [/documentary/, 'Documentary'],
  [/comedy|humou?r|sitcom/, 'Comedy'],
  [/action|adventure|martial arts|superhero/, 'Action'],
  [/drama/, 'Drama'],
  [/classic/, 'Classics'],
  [/fiction|novel/, 'Literary fiction'],
];

/** Picks a category from subject or genre names, e.g. Open Library subjects. */
export function guessGenre(subjects: string[]): string | undefined {
  const text = subjects.slice(0, 30).map((s) => s.toLowerCase());
  for (const [re, genre] of RULES) if (text.some((s) => re.test(s))) return genre;
  return undefined;
}

/** Matches a suggested name to the list (any case), so "sci-fi" style drift is caught. */
export function canonicalGenre(name: string, extra: string[] = []): string | undefined {
  const n = name.trim().toLowerCase();
  if (!n) return undefined;
  return [...GENRES, ...extra].find((g) => g.toLowerCase() === n) ?? guessGenre([n]);
}
