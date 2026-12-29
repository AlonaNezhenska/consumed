import { defineConfig } from 'vite';

/** The search service as one file, for Expo's API route. */
export default defineConfig({
  publicDir: false,
  envDir: false,
  build: {
    ssr: 'src/lib/search/api.ts',
    outDir: 'hosting/server',
    emptyOutDir: false,
    target: 'es2022',
    rollupOptions: { output: { entryFileNames: 'search.js', format: 'es' } },
  },
});
