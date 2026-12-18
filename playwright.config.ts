import { defineConfig, devices } from '@playwright/test';

// This suite only uses the local app and fictional, intercepted API responses.
// The URL is deliberately fixed so CI can never target a live SICOM deployment.
const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/technician-*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  maxFailures: process.env.CI ? 4 : undefined,
  workers: process.env.CI ? 2 : undefined,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'off',
  },
  projects: [
    { name: 'iphone-13-webkit', use: { ...devices['iPhone 13'], browserName: 'webkit' } },
    { name: 'pixel-7-chromium', use: { ...devices['Pixel 7'], browserName: 'chromium' } },
    {
      name: 'compact-phone-chromium',
      use: { ...devices['Pixel 7'], browserName: 'chromium', viewport: { width: 360, height: 640 } },
    },
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'fictional-anon-key-for-local-mobile-tests',
      VITE_APP_URL: baseURL,
      VITE_PUBLIC_APP_URL: baseURL,
    },
  },
});
