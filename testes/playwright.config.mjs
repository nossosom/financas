import { defineConfig, devices } from '@playwright/test';
import { CONFIG } from './config.mjs';

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.mjs/,
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: `http://localhost:4173/${CONFIG.app}/`,
    serviceWorkers: 'block',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'celular', use: { browserName: 'chromium' } }],
  webServer: { command: 'node servidor.mjs', url: `http://localhost:4173/${CONFIG.app}/index.html`, reuseExistingServer: !process.env.CI },
});
