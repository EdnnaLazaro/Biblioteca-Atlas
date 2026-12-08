import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.', testMatch: 'atlas.spec.mjs', globalSetup: './preparar-datos.mjs',
  workers: 1, timeout: 45000, expect: { timeout: 10000 },
  reporter: [['list'], ['html', { outputFolder: 'atlas-demo-report', open: 'never' }]],
  use: { baseURL: 'http://localhost:3000', headless: process.env.ATLAS_DEMO_HEADLESS !== '0',
    trace: 'off', video: 'off', screenshot: 'off' }
});
