# AGENTS.md

Instructions for AI coding agents working on this repository.

## Project

HatMP is an adult (18+) video game built as a desktop/mobile app with **Tauri 2** and a
**Vite**-bundled web front end (jQuery + vanilla JS/TS + SCSS). The original game was developed
by FF5; all rights on the original content (code, story, artwork) remain with their authors —
do not redistribute original content.

Targets: Windows (.exe), Linux (.deb/.rpm/.AppImage) and Android (.apk, aarch64).
The presentation/download site [hatmp.com](https://hatmp.com) is a static Cloudflare Worker —
the game itself cannot be played there.

## Package manager — Yarn 4 (Berry, PnP)

This repo uses **Yarn 4.19.0 with Plug'n'Play** (`.pnp.cjs`, no `node_modules`).

- Always use `yarn` (e.g. `yarn vitest run`, `yarn eslint src`), never `npm` or `npx`.
- Do not run binaries by path (`node_modules/.bin/...` does not exist); use `yarn run` or the
  package scripts.
- `engines`: node `26.15.0`, yarn `4.19.0`.
- A Yarn patch applies on every install: `postcss-px-to-viewport-8-plugin` via the `patch:`
  protocol (patch stored in `.yarn/patches/`). Do not remove it or switch to the unpached
  package.
- After changing dependencies: `yarn install` updates `yarn.lock` and `.pnp.cjs` — commit both.

## Commands

| Task | Command |
|---|---|
| Dev server (Vite, with `--host`) | `yarn dev` |
| Production web build (`dist/`, uploads Sentry source maps) | `yarn build` (analyze: `yarn build:analyze`) |
| Tauri dev / build | `yarn tauri:dev` / `yarn tauri:build` |
| Linux bundles | `yarn tauri:build:linux` |
| Android dev / build (apk, aarch64) | `yarn tauri:android:dev` / `yarn tauri:android:build` |
| Typecheck | `yarn typecheck` |
| Lint everything | `yarn lint` (`lint:js`, `lint:css`, `lint:html`; TS: `lint:ts`) |
| Unit tests (Vitest, jsdom) | `yarn test` |
| Coverage (thresholds enforced: 50% lines/functions/statements, 40% branches) | `yarn test:coverage` |
| E2E (Cypress app; needs `yarn dev` running first) | `yarn test:e2e` / interactive: `yarn test:e2e:open` |
| Website E2E (needs `yarn web:dev` running first) | `yarn test:e2e:website` |
| Playwright E2E | `yarn test:e2e:playwright` |
| Package game assets from `resources/` | `yarn package:assets` (`--dry-run`: `yarn package:assets:dry`) |
| Updater manifest / release file renaming | `yarn updater:manifest` / `yarn release:rename` |
| Website dev / deploy (Cloudflare Worker) | `yarn web:dev` / `yarn web:deploy` |
| Security scan (osv-scanner) | `yarn security:scan` |

`lint:js` only covers `scripts/*.js` and `src/js/**/*.js`; TS files are linted by `lint:ts`.

## Layout

- `src/` — front-end source, aliased in tsconfig/Vite: `@/` → `src/`, plus `@js/` (`src/js`),
  `@ts/` (`src/ts`), `@scss/` (`src/scss`), `@tauri/` (`src/tauri`). `src/js/legacy/**` is
  legacy engine code: excluded from some lint runs and from coverage, do not "modernize" it
  unprompted.
- `src-tauri/` — Rust Tauri backend, capabilities in `src-tauri/capabilities/`.
- `scripts/` — Node build/packaging helper scripts (asset packaging, updater manifest,
  `sync-agents.js`, …).
- `website/` + `worker/` — static download site served by a Cloudflare Worker (wrangler);
  plain HTML/CSS/JS, **no build step**. Release files must be attached to GitHub releases under
  the exact names the site links (`HatMP-windows-x64-setup.exe`, `HatMP-android-arm64.apk`,
  `HatMP-linux-x64.{AppImage,deb,rpm}`).
- `__tests__/` — unit tests; `cypress/` and `playwright/` — E2E tests.
- `resources/` — game assets (fonts, images, video), **not stored in git** (hosted on
  Cloudflare R2); bundled via Tauri, not copied by Vite.
- `public/` — static files copied as-is by Vite.

⚠️ This checkout is still early: `src/`, `src-tauri/`, `index.html`, `__tests__/`,
`playwright/` and even `cypress/e2e/` do not exist yet (only `cypress/support/` does). The
configs (`vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, lint scripts) reference them
anyway; if a build/lint/test fails because they are missing, that is the expected state, not a
bug you introduced.

## Conventions

- TypeScript: `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `isolatedModules`
  (`type`-only imports must use `import type`), `allowImportingTsExtensions` (import extensions
  `.ts` are allowed), `allowJs` + `checkJs` (JS is type-checked too).
- **Two TypeScript versions, on purpose**: `typescript` is an npm alias of TypeScript 6 (needed
  by typescript-eslint, which has no JS API for TS 7), while `typescript7` (native compiler)
  provides the `tsc` binary used by `yarn typecheck`. Do not set `typescript` back to `^7` —
  ESLint would fail to parse TS files. Drop the alias only once typescript-eslint supports
  TypeScript 7.
- Linting is strict and security-focused (`eslint-plugin-security`,
  `eslint-plugin-no-unsanitized`, Stylelint with SCSS + order rules, HTMLHint).
- Sentry: production builds generate `hidden` source maps and `sentryVitePlugin` uploads them
  during `yarn build`. The upload needs `SENTRY_AUTH_TOKEN` (env var or git-ignored
  `.env.sentry-build-plugin`); without it the build still works, only a warning is printed.
- A post-tool Vibe hook lints every file an agent edits; expect lint feedback on each write.

## Agent configuration (`.claude/` is the source of truth)

`.claude/skills/` and `.claude/agents/` are the only place to edit skills and agents.
Generated copies live in `.agents/skills/`, `.codex/agents/` and `.vibe/agents/` and carry a
"do not edit" mark. After editing `.claude/`, run:

```sh
yarn sync-agents        # regenerate copies
yarn sync-agents:check  # verify copies are in sync (CI-safe)
```

Skills and agents: keep descriptions in English, but **trigger phrases in the user's language**
(the author writes in French — add phrases, don't replace existing ones). See
`.claude/TRIGGER-PHRASES.md`.
