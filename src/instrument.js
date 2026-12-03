// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { isTauri } from '@tauri-apps/api/core';
import * as Sentry from '@sentry/browser';
import { defaultOptions, makeRendererTransport, sendBreadcrumbToRust } from 'tauri-plugin-sentry-api';

const appVersion = import.meta.env.VITE_APP_VERSION;
const browserDsn = import.meta.env.VITE_SENTRY_DSN;
const isProduction = import.meta.env.MODE === 'production';

/** Share of the transactions traced in production (every one of them is traced in development). */
const PRODUCTION_TRACES_SAMPLE_RATE = 0.2;

// On Tauri, events are relayed to the Rust process (transport below), which owns the real DSN
// (SENTRY_DSN baked in by src-tauri/build.rs). Outside Tauri the browser SDK sends directly, so it
// needs VITE_SENTRY_DSN; when that is unset, dsn is undefined and the SDK stays disabled.
const tauri = isTauri();

Sentry.init({
  ...defaultOptions,
  environment: import.meta.env.MODE,
  release: appVersion,
  dsn: tauri ? defaultOptions.dsn : browserDsn,

  integrations: (integrations) => {
    const base =
      typeof defaultOptions.integrations === 'function'
        ? defaultOptions.integrations(integrations)
        : integrations;
    return base.concat([
      Sentry.browserTracingIntegration(),
      Sentry.feedbackIntegration({
        colorScheme: 'dark',
        enableScreenshot: false,
        isNameRequired: true,
        isEmailRequired: true
      }),
      Sentry.consoleLoggingIntegration({ levels: ['log', 'error', 'warn'] })
    ]);
  },

  // defaultOptions' transport/beforeBreadcrumb forward through invoke(), which does not exist in a
  // plain browser tab: leave them out there so Sentry's own browser handling is used.
  transport: tauri ? makeRendererTransport : undefined,
  beforeBreadcrumb: tauri ? sendBreadcrumbToRust : undefined,

  tracesSampleRate: isProduction ? PRODUCTION_TRACES_SAMPLE_RATE : 1
});

/** Sentry's structured logging API, re-exported so other modules need not import `@sentry/browser`. */
export const logger = Sentry.logger;
