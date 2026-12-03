# Repository Guidelines

## Project Structure & Module Organization

HatMP is a pnpm-managed Tauri 2 application with a Vite frontend. The frontend is organized under `src/`; legacy
JavaScript lives in `src/js/legacy/` (not versioned). Unit tests use Vitest and belong in `__tests__/`; Cypress
end-to-end specs belong in `cypress/e2e/`. The static download site is under `website/` and is served by a Cloudflare
Worker configured in `worker/`. Tauri desktop/mobile configuration and Rust code live in `src-tauri/`. `public/`
contains web-served files, `resources/` contains game assets (hosted on Cloudflare R2, not Git), `scripts/` contains
maintenance scripts, and `patches/` contains pnpm dependency patches. Agent skills are authored in `.claude/`;
regenerate their mirrored copies with `pnpm sync-agents`.

## Build, Test, and Development Commands

Use the Node and pnpm versions declared in `package.json` (`pnpm@12.26.0`). Run `pnpm install` to install
dependencies. One dev script exists per target: `pnpm dev` starts the web frontend, `pnpm tauri:dev` the desktop app
and `pnpm tauri:android:dev` the Android app. `pnpm build` creates the production web build in `dist/`;
`pnpm tauri:build` packages for the current platform. Use `pnpm test` for Vitest, `pnpm test:e2e` for Cypress (start
`pnpm dev` separately), and `pnpm typecheck` for TypeScript. `pnpm lint` runs ESLint, Stylelint, HTMLHint, and
markdownlint. Website development uses `pnpm web:dev`.

## Coding Style & Naming Conventions

Follow `.editorconfig`: UTF-8, LF endings, final newline, spaces, and two-space indentation for JS/TS, JSON, HTML, and
CSS; Rust uses four spaces. Keep TypeScript under `src/`, styles in CSS/SCSS, and name Cypress specs `*.cy.js` or
`*.cy.ts`. Markdown lines stay within 120 characters. The app is English only: do not add translations. Run the
relevant lint command before submitting; generated agent copies should be updated via the script, not edited directly.

## Testing Guidelines

Add Vitest tests under `__tests__/` and Cypress flows under `cypress/e2e/`. Run `pnpm test` for unit tests and
`pnpm test:e2e` with the Vite server running for browser tests. The website E2E spec targets Wrangler at port 8787; run
`pnpm web:dev` and `pnpm test:e2e:website`.

## Commit & Pull Request Guidelines

This checkout has no Git commit history to establish a commit convention. Use short, imperative commit subjects (for
example, `Fix asset packaging on Windows`). Pull requests should explain the user-visible change, link related issues,
list checks run, and include screenshots for visual changes. Keep unrelated changes separate.

## Security & Configuration

Never commit credentials. Sentry upload credentials belong in `SENTRY_AUTH_TOKEN` or the ignored
`.env.sentry-build-plugin`; do not read secrets files (`.env*` other than `.env.example`). Do not redistribute original
game content or assets without the authors’ consent; see `NOTICE` and `README.md`.
