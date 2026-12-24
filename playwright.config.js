import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 120000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:8000',
    trace: 'retain-on-failure'
  },
  webServer: [
    {
      command: 'python3 -m http.server 8000 --bind 127.0.0.1',
      url: 'http://127.0.0.1:8000/index.html',
      cwd: '.',
      reuseExistingServer: false,
      timeout: 30000
    },
    {
      command: 'npm --prefix wire run dev',
      url: 'http://127.0.0.1:8787/health',
      cwd: '.',
      reuseExistingServer: false,
      timeout: 120000
    }
  ]
});
