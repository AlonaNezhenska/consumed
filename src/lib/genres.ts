/**
 * Categories for the shelf. A fixed starting list keeps AI and lookup
 * suggestions consistent; people can still type their own.
 */
export const GENRES = [
  'Fantasy', 'Science fiction', 'Mystery', 'Thriller', 'Crime', 'Horror', 'Romance',
  'Historical fiction', 'Literary fiction', 'Classics', 'Young adult', "Children's",
  'Comics', 'Poetry', 'Biography', 'History', 'Science', 'Philosophy', 'Self-help',
  'Business', 'Politics', 'Travel', 'Comedy', 'Drama', 'Action', 'Animation', 'Documentary',
] as const;

/** Keywords (lower case, matched inside subject names) → category. First match wins. */
const RULES: [RegExp, string][] = [
  [/science fiction|sci-fi|space opera|dystopi|cyberpunk/, 'Science fiction'],
  [/fantasy|wizard|magic|dragons/, 'Fantasy'],
  [/horror|vampire|ghost/, 'Horror'],
  [/thriller|suspense|spy/, 'Thriller'],
  [/detective|mystery|mysteries/, 'Mystery'],
  [/crime|heist|gangster/, 'Crime'],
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
