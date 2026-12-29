import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createHash } from 'node:crypto';
import { readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { lookup } from 'node:dns/promises';
import { handleApi, isPublicHost } from './src/lib/search/api';

// Strict Content Security Policy for production builds only.
// Exported so public/_headers can be checked against it in tests.
// (The dev server needs inline scripts and styles for hot reload.)
export const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self'",
  "script-src 'self'",
  // Lookup (off by default) talks only to these. See src/lib/lookup.ts.
  "connect-src 'self' https://openlibrary.org https://covers.openlibrary.org https://archive.org https://*.archive.org https://www.wikidata.org https://itunes.apple.com https://*.mzstatic.com https://api.crossref.org https://api.openalex.org https://graphql.anilist.co https://generativelanguage.googleapis.com https://*.supabase.co http://localhost:11434",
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

/** Your own list, for the test server only. Vite copies all of public/, so it's taken out of every build. */
const PRIVATE_FILES = ['my-books.json'];
const keepPrivate = (): Plugin => {
  let out = 'dist';
  return {
    name: 'consumed-keep-private',
    apply: 'build',
    configResolved: (c) => void (out = resolve(c.root, c.build.outDir)),
    closeBundle: () => PRIVATE_FILES.forEach((f) => rmSync(resolve(out, f), { force: true })),
  };
};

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
    const publicFiles = readdirSync('public').filter((f) => !f.startsWith('_') && !PRIVATE_FILES.includes(f));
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
  // The search service is always asked live.
  if (url.pathname.startsWith('/api/')) return;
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

/**
 * The search service (src/lib/search/api.ts) on /api, in the dev and preview
 * servers. Keys come from .env or the environment and stay in this process;
 * only VITE_-prefixed variables ever reach the browser, and none are used.
 */
const searchApi = (): Plugin => {
  let env: Record<string, string> = {};
  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    if (!req.url?.startsWith('/api/')) return next();
    void (async () => {
    // POST /api/ai needs its body and headers; anything else is a plain GET.
    let body: Buffer | undefined;
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const c of req) {
        size += (c as Buffer).length;
        if (size > 3_000_000) {
          res.statusCode = 413;
          res.end();
          return;
        }
        chunks.push(c as Buffer);
      }
      body = Buffer.concat(chunks);
    }
    const headers = new Headers();
    for (const h of ['content-type', 'origin']) {
      const v = req.headers[h];
      if (typeof v === 'string') headers.set(h, v);
    }
    const request = new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`, { method: req.method, headers, ...(body ? { body } : {}) });
    await handleApi(request, {
      env,
      client: req.socket.remoteAddress,
      // A name that points inside a private network is never fetched.
      resolveHost: async (host) => {
        if (!isPublicHost(host)) return false;
        try {
          const all = await lookup(host, { all: true });
          return all.length > 0 && all.every((a) => isPublicHost(a.address));
        } catch {
          return false;
        }
      },
    })
      .then(async (r) => {
        res.statusCode = r.status;
        r.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(Buffer.from(await r.arrayBuffer()));
      })
      .catch(() => {
        res.statusCode = 502;
        res.end();
      });
    })().catch(() => {
      res.statusCode = 400;
      res.end();
    });
  };
  return {
    name: 'consumed-search-api',
    config(_c, { mode }) {
      env = loadEnv(mode, process.cwd(), '');
    },
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
};

export default defineConfig({
  plugins: [svelte(), csp(), serviceWorker(), keepPrivate(), searchApi()],
  test: {
    environment: 'node',
    setupFiles: ['fake-indexeddb/auto'],
    // Browser tests in e2e/ run with Playwright, not Vitest.
    include: ['src/**/*.test.ts'],
  },
});
