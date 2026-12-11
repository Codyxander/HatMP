<p align="center">
    <img src="public/favicon.png" alt="HatMP icon" height="32" width ="32">
</p>

# HatMP

HatMP is a video game where we follow the story of the protagonist who changes sex. 
The game is available for Windows (.exe), Android (.apk) and Linux (.deb, .rpm, .AppImage).The game can be downloaded from the website [hatmp.com](https://hatmp.com).

## ⚠️ ATTENTION: Adult only ⚠️

18+ / Adult content: this game contains explicit sexual content and is intended for adults only. Check the laws and age-rating requirements applicable in your country.

## Development
This game is under development.

### Prerequisites

The project is built with [Tauri 2.0](https://v2.tauri.app) and use [yarn](https://yarnpkg.com) and [nodejs](https://nodejs.org).

* [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites): 
  Prerequisites depend on your OS (Windows, Linux ou MacOS).

* [Android prerequisites](https://v2.tauri.app/start/prerequisites/#android):
  These prerequisites are only mandatory if you are developing for Android.

### Startup

```sh
yarn install                 # Install dependencies (patches are applied automatically)
yarn tauri:dev               # Desktop application in development mode
yarn dev                     # Web version only
yarn test                    # Unit tests (vitest)
yarn build                   # Production web build (dist/)
yarn tauri:build             # Installer or executable for the current platform
yarn tauri:android:build     # Android package for aarch64 target (.apk)
yarn tauri:build:linux       # Linux package (.deb, .rpm, .AppImage)
```

Yarn 4 (Berry) applies the `postcss-px-to-viewport-8-plugin` patch on every
install (declared with the `patch:` protocol in `package.json`, patch stored in
`.yarn/patches/`).

### End-to-end tests (`cypress`)

The e2e specs live in `cypress/e2e/` (`*.cy.{js,ts}`) and run against the Vite
dev server at `http://127.0.0.1:5173` (override it with `CYPRESS_BASE_URL`). Start the dev server first:

```sh
yarn dev              # In a first terminal
yarn test:e2e         # Headless run
yarn test:e2e:open    # Interactive runner
```

The download portal (`website/`) is static and served by Wrangler, not Vite. Its
spec `cypress/e2e/website.cy.ts` has its own script, which targets
`http://127.0.0.1:8787`:

```sh
yarn web:dev          # In a first terminal
yarn test:e2e:website # In a second one
```

### Error monitoring

The project uses [Sentry](https://sentry.io) to get readable stack traces in
production.

* **Dependencies**: `@sentry/browser` and `tauri-plugin-api` (runtime);
  `@sentry/vite-plugin` and `@sentry/cli` (build).

* **Source maps**: production builds (`NODE_ENV=production`) generate `hidden`
  source maps (`build.sourcemap` in `vite.config.ts`). The `sentryVitePlugin`
  uploads them to Sentry during `yarn build`, so minified frames are mapped back
  to the original source. The plugin is disabled in development.

* **Authentication**: the upload needs a Sentry auth token. Create one in Sentry
  (*Settings → Developer Settings → Auth Tokens*) and provide it **without
  committing it**, either through the `SENTRY_AUTH_TOKEN` environment variable
  or a local `.env.sentry-build-plugin` file (already ignored by git):

  ```sh
  SENTRY_AUTH_TOKEN=<your-token>    # .env.sentry-build-plugin
  ```

Without a token, the build still works but the source maps are not uploaded (a
warning is printed).

### Website (`Cloudflare Workers`)

The presentation page of [hatmp.com](https://hatmp.com) lives in `website/`
(plain HTML, CSS and JS, no build step). It only offers the downloads: the game
cannot be played on the website.

```sh
yarn wrangler login         # once, to authenticate with Cloudflare
yarn web:dev                 # local preview (http://localhost:8787)
yarn web:deploy              # publish to Cloudflare
```

The download buttons use GitHub's "latest release" links, so every release must
attach its files under these exact names:

| Platform | File |
| - | - |
| Windows | `HatMP-windows-x64-setup.exe` |
| Android | `HatMP-android-arm64.apk` |
| Linux | `HatMP-linux-x64.AppImage`, `HatMP-linux-x64.deb`, `HatMP-linux-x64.rpm` |

### Quality checks and agent tooling

```sh
yarn lint                # ESLint, Stylelint and HTMLHint
yarn typecheck           # TypeScript
yarn sync-agents         # Regenerate the Codex and Vibe copies of the `.claude/` skills and agents
```

#### Two TypeScript versions

`package.json` installs TypeScript twice, on purpose:

| Dependency | Package | Binary | Used by |
| - | - | - | - |
| `typescript` | `typescript` 6.0.x | `tsc` | typescript-eslint, which imports `typescript` |
| `typescript7` | `typescript` 7.x (npm alias) | `tsc` | the type check (`yarn typecheck`) |

TypeScript 7 is the native compiler: it has no JavaScript API, and
typescript-eslint needs that API (it declares `typescript >=4.8.4 <6.1.0`). The
`typescript` name is therefore an npm alias of TypeScript 6, while the fast
native compiler is installed under the name `typescript7`.

Do not set `typescript` back to `^7`: ESLint would fail to parse TypeScript
files. Once typescript-eslint supports TypeScript 7, the alias can be dropped
and a single `typescript` dependency restored.

The `.claude/` folder is the only source of the skills and agents: `.agents/`
and the agent files of `.codex/` and `.vibe/` are generated by
`scripts/sync-agents.js`, so edit `.claude/` and run `yarn sync-agents`. The
hooks of the three tools run on Node.

## Game assets

The game assets (`resources/`) are **not stored in git**; they are hosted on
Cloudflare R2.

## Contributing

Issues and pull requests are welcome.

# Legacy folder

All files present in this folder, including the rooms folder, are not modified and come from the original code.
When editing, the modified files will be in the `js` folder.

This folder will not be connected to the html, it is used for modernizing it and it is the `js` folder which will contain the modernized and connected code.

## Credits and license

The original game was developed by **FF5**
([Patreon](https://www.patreon.com/FF5)). This version is developed with the
original developer's permission.

The original game does not provide any license, so **all rights remain with
their respective authors**. No open-source license is granted for the original
content (code, story, artwork). Do not redistribute it without the authors'
consent.
