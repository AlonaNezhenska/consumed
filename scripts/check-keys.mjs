// Checks the search keys in .env (or the environment) without printing them.
//   npm run keys          which sources are set up
//   npm run keys -- --live  also asks each one a tiny question to be sure the key works
import { existsSync, readFileSync } from 'node:fs';

const env = { ...process.env };
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && m[2] && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} else console.log('No .env here yet. Copy .env.example to .env and paste your keys in.\n');

const SOURCES = [
  { name: 'TMDB (films and series)', needs: ['TMDB_API_KEY'], test: async () => {
    const k = env.TMDB_API_KEY;
    const bearer = k.length > 40;
    const r = await fetch(`https://api.themoviedb.org/3/configuration${bearer ? '' : `?api_key=${encodeURIComponent(k)}`}`, bearer ? { headers: { Authorization: `Bearer ${k}` } } : {});
    return r.ok;
  } },
  { name: 'IGDB (games)', needs: ['IGDB_CLIENT_ID', 'IGDB_CLIENT_SECRET'], test: async () => {
    const r = await fetch('https://id.twitch.tv/oauth2/token', { method: 'POST', body: new URLSearchParams({ client_id: env.IGDB_CLIENT_ID, client_secret: env.IGDB_CLIENT_SECRET, grant_type: 'client_credentials' }) });
    return r.ok;
  } },
  { name: 'Google Books', needs: ['GOOGLE_BOOKS_API_KEY'], test: async () => {
    const r = await fetch(`https://www.googleapis.com/books/v1/volumes?q=dune&maxResults=1&key=${encodeURIComponent(env.GOOGLE_BOOKS_API_KEY)}`);
    return r.ok;
  } },
  { name: 'Listen Notes (podcasts)', needs: ['LISTEN_NOTES_API_KEY'], test: async () => {
    const r = await fetch('https://listen-api.listennotes.com/api/v2/genres', { headers: { 'X-ListenAPI-Key': env.LISTEN_NOTES_API_KEY } });
    return r.ok;
  } },
  { name: 'OpenAlex (papers, optional)', needs: ['OPENALEX_API_KEY'] },
];

const live = process.argv.includes('--live');
let missing = 0;
for (const s of SOURCES) {
  const absent = s.needs.filter((k) => !env[k]);
  if (absent.length) {
    missing++;
    console.log(`○ ${s.name}: waiting for ${absent.join(' and ')}`);
    continue;
  }
  if (live && s.test) {
    const ok = await s.test().catch(() => false);
    console.log(`${ok ? '●' : '✕'} ${s.name}: ${ok ? 'key works' : "key didn't work (check it was copied whole)"}`);
  } else console.log(`● ${s.name}: set`);
}
console.log(`\nOpen Library, Wikidata, iTunes and Crossref need no key.${missing ? ' Restart the app after adding keys.' : ''}`);
