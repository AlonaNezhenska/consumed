import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// Strict Content Security Policy for production builds only.
// Exported so public/_headers can be checked against it in tests.
// (The dev server needs inline scripts and styles for hot reload.)
export const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self'",
  "script-src 'self'",
  // Lookup (off by default) talks only to these. See src/lib/lookup.ts.
  "connect-src 'self' https://openlibrary.org https://covers.openlibrary.org https://archive.org https://*.archive.org https://www.wikidata.org",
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

export default defineConfig({
  plugins: [svelte(), csp()],
  test: {
    environment: 'node',
    setupFiles: ['fake-indexeddb/auto'],
  },
});
