import { defineConfig, devices } from '@playwright/test';

// End-to-end tests run against the production build, with its strict CSP
// and service worker, exactly as users get it.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4180',
    trace: 'retain-on-failure',
    // Lookup must never reach the network during tests.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4180 --strictPort --bypass-lock',
    url: 'http://localhost:4180',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // A made-up database, so accounts show in tests and nothing real is ever reached.
    env: { VITE_SUPABASE_URL: 'https://consumed-tests.supabase.co', VITE_SUPABASE_ANON_KEY: 'not-a-real-key-only-for-tests' },
  },
});
