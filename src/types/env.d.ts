// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// Vite types every `import.meta.env.*` key as `any`. Declare the ones the app reads.
interface ImportMetaEnv {
  /** App version, injected by `define` in vite.config.ts (from package.json). */
  readonly VITE_APP_VERSION: string | undefined;
  /** Sentry DSN for plain-browser builds; unset disables the SDK outside Tauri. */
  readonly VITE_SENTRY_DSN: string | undefined;
  /** Base URL of the asset CDN (Cloudflare R2); unset disables asset download on the web. */
  readonly VITE_ASSETS_BASE_URL: string | undefined;
}
