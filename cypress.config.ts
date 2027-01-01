// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from 'cypress';

const isCI = Boolean(process.env.CI);

const VIEWPORT_WIDTH = 1280;
const VIEWPORT_HEIGHT = 720;
const CI_RETRIES = 2;

export default defineConfig({
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL ?? 'http://127.0.0.1:5173',
    specPattern: 'cypress/e2e/**/*.cy.{js,jsx,ts,tsx}',
    supportFile: 'cypress/support/e2e.ts',
    fixturesFolder: false,
    viewportWidth: VIEWPORT_WIDTH,
    viewportHeight: VIEWPORT_HEIGHT,
    retries: {
      runMode: isCI ? CI_RETRIES : 0,
      openMode: 0,
    },
    setupNodeEvents() {
      // Add Node event handlers here when the E2E suite needs them.
    },
  },
});
