# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

## Project

HatMP is an adult (18+) visual novel about a man who undergoes a gender transition. It is a Tauri v2 app with a
vanilla JS/TS + jQuery front end built by Vite, shipped for Windows (.exe), Linux (.deb, .rpm, .AppImage) and Android
(.apk).

## Current state of the repository

As of 2027-01-01 the working tree holds **only the tooling and the download portal** (`website/`, `worker/`): the root
`index.html`, `src/`, `src-tauri/`, `__tests__/`, `cypress/`, `playwright/` and `resources/` are absent, although the
configs, scripts and skills refer to them. Check what exists before relying on a path below, and update this section when the code lands. Until then:

- `pnpm test`, `lint:css` and `lint:ts` fail because they match no file; `dev`, `build` and `tauri:*` have nothing to run on.
- `typecheck` and `lint:js` work, but only cover the scripts, the configs and what they import.

## Commands

Use pnpm (the Node and pnpm versions are pinned in `engines`).

```sh
pnpm dev                     # Vite dev server on port 5173 (strict)
pnpm tauri:dev               # desktop app
pnpm build                   # production front end; uploads source maps to Sentry when a token exists
pnpm lint                    # JS + CSS + HTML; TypeScript is separate: pnpm lint:ts
pnpm typecheck
pnpm test                    # Vitest, one run
pnpm exec vitest run __tests__/src/js/<name>.test.js     # one file
pnpm exec vitest run -t "<test name>"                    # by name
pnpm test:e2e                # Cypress; start `pnpm dev` first
pnpm exec cypress run --spec cypress/e2e/<name>.cy.ts    # one spec
pnpm test:e2e:playwright     # Playwright; starts the dev server itself
pnpm sync-agents             # after any change in .claude/skills or .claude/agents
```

`pnpm package:assets` publishes the asset packs to Cloudflare R2: preview with `pnpm package:assets:dry`, and ask before
publishing.

## Architecture

This describes the intended design, taken from the configs and from `.claude/skills/`.

### Legacy engine and its migration

- `src/legacy/` is the original game engine: classic scripts that share globals. It is git-ignored, so git cannot
  restore it, and it is excluded from lint, typecheck and tests.
- `src/js/` holds the engine scripts migrated to ES modules (JavaScript with strict JSDoc types). New code goes in
  `src/ts/`; `src/tauri/` (`@tauri`) wraps the Tauri APIs.
- `src/main.ts` imports the migrated modules, then calls `loadLegacyScripts()` from `src/ts/legacy-loader.ts`, which
  loads the remaining scripts in `CORE_ORDER`. A script must never be loaded in both versions.
- A migrated module exposes its API to the remaining legacy code with `Object.assign(globalThis, { name })`. Rooms call
  these functions by position: keep names, argument order and return values.
- Migrate one script at a time with the `legacy-to-esm` skill: behaviour is proven by a fixture recorded from the
  original. Use `save-compat-check` when saved state changes.

### Game media

- `resources/` (15k+ files) is git-ignored and never goes through Vite or into `dist/`. `scripts/package-assets.js`
  zips it into packs on R2, which the installed app downloads and extracts.
- Resolve media with `resourceUrl()` from `src/ts/resource-loader.ts`. In dev, a plugin in `vite.config.ts` serves
  `/images`, `/video` and `/fonts` from `resources/`. In packaged builds, `src/ts/legacy-resource-urls.ts` rewrites the
  engine's relative `./images/...` URLs, but not `url(./images/...)` in CSS.
- Paths are case-sensitive on Linux and Android, so a mismatch goes unnoticed on Windows (`sync-assets-check` skill).

### Download portal

- `website/` is a static page with no build step. `worker/` is a separate pnpm project (own lockfile and
  `node_modules`) that serves it as a Cloudflare Worker on hatmp.com: run `pnpm web:dev` from `worker/`. Deployment
  (`web:deploy`) is denied to agents.
- `DOWNLOADS` in `website/site.js` is the source of the release file names: the page links to GitHub's latest release
  by name, and `scripts/release-rename.js` copies the built installers under those names. They must not change between
  releases.

### Build constraints

- Path aliases (`@`, `@js`, `@ts`, `@scss`, `@tauri`) are declared in four places to keep in sync: `vite.config.ts`,
  `vitest.config.ts`, `tsconfig.json` and `eslint.config.js`. Vitest does not extend the Vite config.
- `jquery-ui` is imported dynamically because it needs `window.jQuery` first. Its chunk rule in `vite.config.ts` covers
  only `jquery-ui/ui/`; widening it breaks that order.
- PostCSS converts `px` to `vw` against a 1920px viewport, using the patched plugin in `patches/`.
- `build.target` must match `.browserslistrc` (Chrome 105, Safari 15).
- The CSP is `script-src 'self'`: no inline event handlers in markup.
- Two TypeScript versions coexist on purpose: TS 6 (`typescript`) for typescript-eslint, TS 7 for the typecheck.

### Tests

Vitest runs in the `node` environment by default. A test that needs the DOM starts with `// @vitest-environment jsdom`.
Tests in `__tests__/` mirror the source tree.

## Repository rules

- Every file needs an SPDX header (`Copyright 2026 Codyxander.` / `SPDX-License-Identifier: Apache-2.0`), or an entry in
  `REUSE.toml` when it cannot hold comments. A hook runs `reuse lint` (through `uvx`) before each commit and blocks it
  on failure.
- `.claude/` is the source of the skills and agents. `.agents/skills/`, `.codex/agents/` and `.vibe/agents/` are
  generated by `pnpm sync-agents`: do not edit files carrying its "Generated by" mark. `.hermes/` is not covered by
  that script.
- Hooks block edits to lockfiles, `dist/`, `src-tauri/target/` and `src-tauri/gen/` (except `build.gradle.kts`), and any
  shell command that names a `.env` file. They also lint each edited script, style or HTML file.
- `VITE_*` variables are exposed in the shipped front end: never put a secret in one. `.env.example` documents them all.
- The Git repository uses the SHA-256 object format, which some Git tools and hosts do not support.
- pnpm refuses package versions less than 7 days old (`minimumReleaseAge` in `pnpm-workspace.yaml`).
