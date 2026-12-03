# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

HatMP is a pnpm-managed Tauri 2 app (Windows, Android, Linux) with a Vite 8 frontend: a port of an adult visual-novel
game whose original engine is legacy JavaScript. See `AGENTS.md` for repository guidelines and `README.md` for setup
details; they are not repeated here.

## Commands

Use the exact Node and pnpm in `package.json` `engines` (`engineStrict: true`). Always run scripts through `pnpm`.

```sh
pnpm dev                      # web: Vite frontend (port 5173, strictPort)
pnpm tauri:dev                # desktop: Tauri app
pnpm tauri:android:dev        # Android: Tauri app on a device or emulator
pnpm build                    # production web build -> dist/ (uploads source maps to Sentry if a token is set)
pnpm tauri:build              # package the desktop app for the current platform
pnpm typecheck                # tsc --noEmit (TypeScript 7 native compiler)
pnpm lint                     # lint:js + lint:css + lint:html + lint:md
pnpm lint:legacy              # lint src/js/legacy separately (excluded from lint:js)
pnpm lint:fix
pnpm test                     # vitest run
pnpm exec vitest run __tests__/path/file.test.js          # a single file
pnpm exec vitest run -t "test name"                       # a single test by name
pnpm test:coverage            # istanbul, thresholds 50% lines/functions/statements, 40% branches
pnpm test:e2e                 # Cypress; `pnpm dev` must already be running
pnpm web:dev && pnpm test:e2e:website   # download-site spec, targets Wrangler on :8787
pnpm package:assets:dry       # build asset packs without uploading to R2
pnpm sync-agents              # regenerate .agents/, .codex/agents, .vibe/agents from .claude/
pnpm sync-agents:check        # fails if the copies are stale
pnpm check:reuse              # REUSE licence headers (also a pre-commit hook)
```

## Architecture

- **Two TypeScript versions on purpose.** `typescript` is an npm alias of TS 6 (needed by typescript-eslint, which
  requires the JS API); `typescript7` is the native TS 7 compiler that provides the `tsc` binary. Never set
  `typescript` back to `^7`.
- **Legacy engine bridge.** The game engine is ~270 classic scripts in `src/js/legacy/` that share globals and depend
  on load order, so they cannot be bundled as ES modules. `scripts/legacyEnginePlugin.js` exposes the
  `virtual:legacy-engine` module (`LEGACY_SCRIPTS`), serves the scripts untouched at `legacy/<file>` in dev and copies
  them in the build. `src/ts/legacy-engines.ts` loads them in order once jQuery is on `window`. In tests,
  `vitest.config.ts` stubs the virtual module as an empty list.
- **Load order file.** `original-js-loaded.txt` (project root) lists the scripts, one path per line relative to
  `src/js/legacy/` (for example `global.js`, `room/room000.js`). Only lines ending in `.js` count: blank lines and
  other text are ignored. Files in `ES_MODULE_CANDIDATES` (currently `global.js`) are skipped from the list once they
  are migrated to ES modules.
- **`src/js/` is not versioned** (gitignored). It only holds the original legacy scripts in `src/js/legacy/`, which are
  not licensed for redistribution but must stay on disk for the dev server and the build. All other source is under
  `src/ts/`, `src/tauri/`, `src/scss/` and `src/types/`.
- **English only.** The game and the app UI ship in English only, like the original: there is no i18n layer, locale
  file or `?lang=` parameter. Do not add a translation helper, even where generic skills suggest one for
  "internationalised" projects.
- **Strict CSP:** `script-src 'self'`, so no inline scripts, `eval` or `blob:`. jQuery must be set on `window.jQuery`
  before the dynamic `import('jquery-ui')`. The `vite.config.ts` chunk groups keep jquery-ui's JS out of the group
  that matches its CSS, to preserve this ordering (see the comment there before changing `codeSplitting`).
- **Path aliases** (duplicated in `vite.config.ts`, `vitest.config.ts` and `tsconfig.json`; change all three
  together): `@/` to `src/`, `@ts/` to `src/ts/`, `@tauri` and `@tauri/` to `src/tauri/`, `@scss/` to `src/scss/`.
- **Game assets are not in git.** `resources/` is gitignored and hosted on Cloudflare R2.
  `scripts/package-assets.js` builds the packs and a `manifest.json` and publishes them. In dev,
  `legacyEnginePlugin` serves `/images`, `/video` and `/fonts` read-only from `resources/`. Native builds read assets
  from `$APPLOCALDATA/assets` and the web build from the CDN. Vite's watcher ignores `resources/` (15k+ files).
- **Release pipeline.** `scripts/updater-manifest.js` writes the Tauri updater `latest.json` per platform (`--merge`
  combines manifests built on different machines). The download site (`website/`, static, no build step) links to
  GitHub "latest release" assets that must keep the exact file names listed in the README table.
  `worker/wrangler.toml` is the Cloudflare Worker config that serves `website/` as static assets on the `hatmp.com`
  custom domain; `pnpm web:dev` runs it locally.
- **Sentry** is wired in `src/instrument.js` (release = `VITE_APP_VERSION`, injected by `vite.config.ts`) and via
  `sentryVitePlugin` on production builds only.

## Conventions specific to this repo

- Every authored file carries `// SPDX-License-Identifier: Apache-2.0` and `// Copyright 2026 Codyxander` (REUSE
  check: `pnpm check:reuse`; paths without a header are covered by `REUSE.toml`). Original game content is not
  licensed; do not redistribute it.
- `.claude/` is the single source for agent skills and agents. `.agents/`, `.codex/agents/` and `.vibe/agents/` are
  generated by `scripts/sync-agents.js`: edit `.claude/`, then run `pnpm sync-agents`.
- Hooks (`.claude/settings.json`, shared with Codex and Vibe through `.claude/hooks/lib`) run on Node. They block hand
  edits to protected paths (lockfiles, `dist/**`, `src-tauri/target/**`, `src-tauri/gen/**`, `node_modules`; see
  `.claude/hooks/lib/protected-paths.js`) and any shell command that names a secrets file (`.env*`, except
  `.env.example`), even to read it. A post-edit hook runs the linters on edited files.
- `.claude/settings.json` permissions: only test, lint, typecheck and build commands are auto-allowed; destructive git
  commands and deploys ask first; secrets files and `~/.ssh`, `~/.aws` are denied for reading.
- ESLint is strict on security (`eslint-plugin-security`, `no-unsanitized`). Regex literals and `innerHTML` are flagged;
  follow existing patterns (commented regexes, no unsafe regex).
- Vitest runs in `node` by default with a single fork. A test needing a DOM adds `// @vitest-environment jsdom` at the
  top. Unit tests go in `__tests__/` (mirroring `src/`, plus `hooks/` and `scripts/`); Cypress specs are `*.cy.js` or
  `*.cy.ts` in `cypress/e2e/`, with page objects in `cypress/support/pages/`.
- pnpm supply-chain settings (`pnpm-workspace.yaml`): `minimumReleaseAge` of 7 days, `strictDepBuilds`,
  `blockExoticSubdeps`. A fresh dependency release may be refused; use `minimumReleaseAgeExclude` deliberately, with a
  comment. New lifecycle scripts need `pnpm approve-builds`.
- Secrets (`SENTRY_AUTH_TOKEN`, R2 credentials) live in the git-ignored `.env.local` and `.env.sentry-build-plugin`.
- On Windows, stopping Wrangler can leave `workerd.exe` holding port 8787; run `Stop-Process -Name workerd` before
  `pnpm web:dev` again.
