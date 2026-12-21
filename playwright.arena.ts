import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/arena',
  testMatch: '**/*.pw.ts',
  workers: 1,
  timeout: 45000,
  expect: { timeout: 8000 },
  reporter: 'list',
  outputDir: 'test-results/arena',
  use: { baseURL: 'http://127.0.0.1:4209', browserName: 'chromium', video: 'off', trace: 'off' },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js preview --config vite.arena.ts',
    url: 'http://127.0.0.1:4209/arena.html',
    reuseExistingServer: false,
  },
})
