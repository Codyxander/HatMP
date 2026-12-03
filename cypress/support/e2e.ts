// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/// <reference types="cypress" />

// Support file loaded before every E2E spec (see `supportFile` in cypress.config.ts).
// Specs never reach real third-party services: block the hosts the pages could call.
const HTTP_NO_CONTENT = 204;

// Accepts "sentry.io" and any subdomain. Matches "o123.ingest.sentry.io", rejects "notsentry.io".
// Tester: https://regex101.com/?regex=%28%5E%7C%5C.%29sentry%5C.io%24&flavor=javascript&testString=o123.ingest.sentry.io%0Anotsentry.io
const SENTRY_HOST = /(^|\.)sentry\.io$/;

beforeEach(() => {
  cy.intercept({ hostname: SENTRY_HOST }, { statusCode: HTTP_NO_CONTENT, body: '' });
});
