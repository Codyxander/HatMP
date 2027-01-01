// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

import { defineConfig, devices } from '@playwright/test';

const DEV_SERVER_PORT = 5173;

export default defineConfig({
  testDir: './playwright/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['junit', { outputFile: 'reports/playwright-junit.xml' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${DEV_SERVER_PORT}`,
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'pnpm dev',
    url: `http://127.0.0.1:${DEV_SERVER_PORT}`,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
