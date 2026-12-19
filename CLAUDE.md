# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

HatMP is an 18+ game built with Tauri v2 (Rust), Bun, Vite and TypeScript. It wraps the original FF5 game engine (plain jQuery-era JavaScript) in a modern shell. `AGENTS.md` and `README.md` hold the general overview; this file only covers what takes several files to understand.

## Commands

Package manager is **Bun** (never npm/yarn).

```sh
bun run dev                  # Vite only (web), port 5173, strictPort
bun run tauri:dev            # Desktop app (runs `bun run dev` itself)
bun run build                # Web build to dist/ (NODE_ENV=production, uploads source maps to Sentry if a token exists)
bun run tauri:build          # Installer for the current platform
bun run typecheck            # tsc --noEmit (TypeScript 7 native compiler, see below)
bun run lint                 # lint:js + lint:css + lint:html; lint:ts for src/**/*.ts
bun run test                 # Vitest, whole suite
bunx vitest run __tests__/src/ts/save-export.test.ts   # one file
bunx vitest run -t "name"    # one test by name
bun run test:e2e             # Cypress, needs `bun run dev` running
bun run test:e2e:playwright  # Playwright smoke test
bun run sync-agents          # regenerate .agents/, .codex/, .vibe/ from .claude/ (edit .claude/ only)
```

`typescript` is deliberately an alias of TypeScript 6 (typescript-eslint needs its JS API); the type check uses the `typescript7` alias. Do not bump `typescript` to `^7`.

## Architecture

### Two code bases in one front end

- `src/ts`, `src/tauri`, `src/main.ts`, `src/game-entry.ts`, `src/settings.ts`: the modern shell (TypeScript, ES modules).
- `src/legacy/*.js`: the original engine. **Classic scripts with no import/export**; they share state through top-level `var`/functions (`g`, `gv`, `room1`, …). Do not modify unless necessary.
- `src/js/`: modernized ES-module versions of legacy files (e.g. `global.js`, which exposes `g` on the global scope). A file modernized there must no longer be loaded from `src/legacy`, or it would replace the module's state.

`src/ts/legacy-loader.ts` globs `src/legacy/**/*.js` as `?url&no-inline` assets and appends them as real `<script>` elements, in the original load order (`CORE_ORDER`, then rooms by number). This keeps global-scope semantics and satisfies `script-src 'self'`. It also delays jQuery `ready` handlers until every script is loaded. `main.ts` awaits it before anything else; jQuery and jquery-ui are put on `window` first because the legacy code reads them globally.

Path aliases (vite.config.ts and tsconfig): `@tauri`, `@scss/`, `@ts/`, `@js/`, `@/` (= `src/`). Tauri APIs go through the `src/tauri/` wrappers, not direct `@tauri-apps/*` imports (except `isTauri`).

### Bootstrap flow (`src/main.ts`)

Desktop: restore window state → `runAssetSync()` (downloads/extracts asset packs from R2 into `$APPLOCALDATA/assets`, UI in `sync-screen.ts`, logic in `sync-assets.ts` + Rust `asset_sync.rs`) → `completeBootstrap()` (fonts, resource hydration, save export, menus, game entry). Web: `completeBootstrap()` directly.

### Game assets (`resources/`, not in git)

Media is never bundled into `dist/`. Hosted on Cloudflare R2, packaged by `scripts/package-assets.js`, synced at runtime on desktop; on web served from the CDN under `/web-assets/`. URL resolution lives in `src/ts/resource-loader.ts` (`resourceUrl`, `resourceBaseUrl`, `hydrateResourceImages` for `[data-resource]`, `hydrateResourceCssVars`).

**Pitfall:** the legacy engine and `index.html` hard-code `./images/…`, `./video/…`, `./fonts/…`. These only resolve in dev/preview, thanks to the `serveLocalResources` plugin in `vite.config.ts`. In packaged builds `src/ts/legacy-resource-urls.ts` rewrites them (innerHTML, `insertAdjacentHTML`, `setAttribute`, `.src` setters, existing markup) to `resourceBaseUrl()`. New legacy-style code using relative media URLs relies on that module. CSS `url(./images/…)` is not covered.

### Tauri / CSP

`src-tauri/tauri.conf.json` sets a strict CSP (`script-src 'self'`, no inline script, no eval) and enables the asset protocol only for `$APPLOCALDATA/**`. Capabilities live in `src-tauri/capabilities/`; a custom plugin is in `src-tauri/plugins/`. Updater endpoint is GitHub Releases `latest.json`.

### Styling

SCSS with PostCSS converting `px` to viewport units (`postcss-px-to-viewport-8-plugin`); Stylelint standard-scss. Regex literals in config are documented with a regex101 "Tester" link comment; keep that habit.

## Conventions worth knowing

- New code is `.ts`; hooks enforce functional style (no raw `for`/`while` loops, prefer `.map/.filter/.reduce`).
- Files are UTF-8 with LF. Tests: `__tests__/` mirrors `src/` (`*.test.ts`); E2E in `cypress/e2e` and `playwright/`.
- `.claude/` is the single source of skills and agents; never hand-edit `.agents/`, `.codex/`, `.vibe/`.
- Secrets (`.env*`, `src-tauri/keystore.properties`, `*.keystore`) are git-ignored; do not read or write them.
