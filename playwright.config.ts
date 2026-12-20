import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 150_000,
  workers: 2,
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4175', channel: 'chrome', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', channel: 'chrome' } },
  ],
  webServer: { command: 'npm run build:web && npx vite preview --config web/vite.config.ts --port 4175 --strictPort', url: 'http://localhost:4175', reuseExistingServer: false, timeout: 120_000 },
});
