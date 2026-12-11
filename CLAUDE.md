# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

`AGENTS.md` is the shared agent guide (project, command table, conventions, `.claude/` sync rules): read it first. This file only adds what it does not cover.

## Commands

Yarn 4 with Plug'n'Play: always `yarn`, never `npm`/`npx`, never `node_modules/.bin/...`.

- Single unit test: `yarn vitest run __tests__/scripts/package-assets.test.js` (add `-t "name"` to filter). Tests default to the `node` environment; a test that needs a DOM opts in with a `// @vitest-environment jsdom` comment.
- Everything else (`yarn typecheck`, `yarn lint`, `yarn test`, `yarn test:coverage`, `yarn test:e2e`, `yarn test:e2e:playwright`, builds): see the table in `AGENTS.md`.
- E2E specs (`cypress/e2e/`, `playwright/e2e/`) expect the dev server on port 5173 (`strictPort`). Playwright starts it itself (`yarn run dev`); Cypress needs `yarn dev` running.

## Architecture

A Tauri 2 shell around a Vite web front end. The same `src/main.ts` bundle runs in the Tauri webview and in a plain browser, and branches on `isTauri()`.

**Boot flow (`src/main.ts`)** is a top-level-`await` sequence, so order matters:
1. jQuery is put on `globalThis` *before* `jquery-ui` is imported: `jquery-ui` and `src/legacy/**` read `jQuery`/`$` as globals and nothing else defines them. Static imports are hoisted, so this has to stay as dynamic `await import(...)` statements.
2. `setupSettings()` and `initAgeGate()` wire the page. `index.html` ships the age-gate `<dialog>` with `open` (visible before any JS runs); `initAgeGate()` reopens it as a real modal. Anything that clicks it (E2E) must wait for `:modal`, otherwise the click lands on an unwired button.
3. `bootstrap()`: restores window state, enforces landscape, then **Tauri** → `runAssetSync()` (download/extract asset packs, with a retry screen) and then `completeBootstrap()`; **web** → `completeBootstrap()` directly. `completeBootstrap()` loads fonts, hydrates resource images/CSS variables, then enables the Play button (`game-entry.ts`).

**Game engine**: `src/legacy/**` is the original FF5 engine (plain JS using the `$` global). It is excluded from ESLint and from coverage and must not be modernized unprompted. The new TypeScript only wraps it: the game markup exists from the start and `setupGameEntry` just unhides it.

**Assets are not in git.** `resources/` is git-ignored and hosted on Cloudflare R2. `scripts/package-assets.js` zips it into packs (a desktop tier and an Android tier with recompressed images), uploads them and publishes a `manifest.json`. At runtime on desktop, `src/ts/sync-assets.ts` + `manifestIO.ts` diff the remote manifest against local state and download changed packs; on the web, assets are loose files served from the CDN under `/web-assets/`. All asset URLs go through `resourceUrl()` in `src/ts/resource-loader.ts`, which is async; synchronous legacy code relies on the hydration step to pre-resolve them.

**`src/tauri/`** holds one thin wrapper per Tauri plugin (fs, store, http, updater, …); app code imports `@tauri/<name>` rather than `@tauri-apps/*` directly. Wrappers rethrow with the Tauri error as `cause`, and `main.ts` prints the whole cause chain.

**Sentry** is initialized by `src/instrument.js` (first import of `main.ts`): on Tauri events are relayed to the Rust process through `tauri-plugin-sentry-api`; in a browser the SDK sends directly with `VITE_SENTRY_DSN`.

## Gotchas

- **Yarn PnP**: a package that imports something it does not declare fails under PnP although it works with `node_modules` (this broke `tauri-plugin-sentry-api` → `@sentry/core`). Add the missing package as a direct dependency. Keep `@sentry/browser` and `@sentry/core` on the same version, otherwise their `Envelope` types clash in `src/instrument.js`. A tool that reads files by path out of a package zip cannot work: `axe-core` is `dependenciesMeta.unplugged` for `cypress-axe`.
- `yarn.lock` is protected by the `.claude/hooks` pre-edit guard (as are `dist/**` and `.env*` files): change it only through `yarn add`/`yarn up`/`yarn install`.
- The repository uses the **SHA-256 git object format**. The SonarQube scanner's JGit cannot read that index, so the scan in `.github/workflows/build.yml` runs with `sonar.scm.disabled` and explicit exclusions. Keep `#` comments out of its folded `args: >` block: they would be passed to the scanner.
- With the Vite dev server on Windows, the PnP "virtual" path can make `/@vite/client` return 404, so local E2E runs may fail where CI passes.
- `src/legacy/` is the original FF5 engine, kept as-is. `src/js/` (alias `@js`, `lint:js` glob) is reserved for the author's own future JavaScript work on the legacy engine and does not exist yet: that is intended, not a stale path. `src-tauri/` is not in this checkout yet, so `tauri:*` commands fail.
- Commits and all files are in English (user-level rule); skill/agent trigger phrases are the exception and stay in the author's language (French), see `.claude/TRIGGER-PHRASES.md`.
