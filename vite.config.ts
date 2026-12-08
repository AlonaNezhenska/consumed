import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';

// Strict Content Security Policy for production builds only.
// Exported so public/_headers can be checked against it in tests.
// (The dev server needs inline scripts and styles for hot reload.)
export const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self'",
  "script-src 'self'",
  // Lookup (off by default) talks only to these. See src/lib/lookup.ts.
  "connect-src 'self' https://openlibrary.org https://covers.openlibrary.org https://archive.org https://*.archive.org https://www.wikidata.org https://generativelanguage.googleapis.com http://localhost:11434",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const csp = (): Plugin => ({
  name: 'consumed-csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
});

/**
 * Writes dist/sw.js: precaches every built file so the app works fully
 * offline. Only same-origin GET requests are handled; lookup requests to
 * other sites always go to the network. The cache name changes with every
 * build, and old caches are removed once the new version takes over.
 * Your library lives in IndexedDB, which the service worker never touches.
 */
const serviceWorker = (): Plugin => ({
  name: 'consumed-sw',
  apply: 'build',
  generateBundle(_options, bundle) {
    const publicFiles = readdirSync('public').filter((f) => !f.startsWith('_'));
    // index.html is added by Vite after this runs, so it's listed by hand.
    const files = [...new Set([...Object.keys(bundle), ...publicFiles, 'index.html'])].sort();
    const version = createHash('sha256').update(files.join('|')).digest('hex').slice(0, 12);
    const assets = ['./', ...files.map((f) => `./${f}`)];
    const source = `// Generated at build time by vite.config.ts. Do not edit.
const CACHE = 'consumed-${version}';
const ASSETS = ${JSON.stringify(assets)};

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('consumed-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page asks the new version to take over when the user taps "Reload".
self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // Any page (including ?add=book and shared links) is the app shell.
    e.respondWith(caches.match('./index.html').then((r) => r || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
});
`;
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
});

export default defineConfig({
  plugins: [svelte(), csp(), serviceWorker()],
  test: {
    environment: 'node',
    setupFiles: ['fake-indexeddb/auto'],
    // Browser tests in e2e/ run with Playwright, not Vitest.
    include: ['src/**/*.test.ts'],
  },
});
