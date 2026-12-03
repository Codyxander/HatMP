<p align="center">
  <img src="public/favicon.png" alt="HatMP icon" height="32" width="32">
</p>

# HatMP

HatMP is a video game that follows the story of a male protagonist who will change gender.
The game is playable on Windows (.exe), Android (.apk), and Linux (.deb, .rpm, .AppImage).
The game can be downloaded from the website [hatmp.com](https://hatmp.com).

## ⚠️ Adult only ⚠️

The game is forbidden to minors 🔞 because it contains scenes with explicit sexual content.

## ⚠️ ATTENTION ⚠️

The original game is still in development, which is why this version is also in development.

## Development

### Prerequisites

The project is built with [Tauri 2.0](https://v2.tauri.app)
and uses [pnpm](https://pnpm.io) as its package manager (on [Node.js](https://nodejs.org)).
pnpm reads the project's `package.json` and runs its scripts with `pnpm <name>`.

* [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites):
  The prerequisites depend on your machine's OS (Windows, Linux, or MacOS).

* [Android prerequisites](https://v2.tauri.app/start/prerequisites/#android):
  These prerequisites are only mandatory if you develop for Android.

### Startup

```sh
pnpm install             # Install dependencies (the patches of patches/ are applied automatically)
pnpm tauri:dev           # Desktop application in development mode
pnpm dev                 # Web version only
pnpm test                # Unit tests (vitest)
pnpm build               # Production web build (dist/)
pnpm tauri:build         # Installer or executable for the current platform
pnpm tauri:android:build # Android package for aarch64 target (.apk)
pnpm tauri:build:linux   # Linux package (.deb, .rpm, .AppImage)
```

pnpm applies the `postcss-px-to-viewport-8-plugin` patch from `patches/` on every install
(declared in `pnpm.patchedDependencies` of `package.json`). The other pnpm settings of the project live in
`pnpm-workspace.yaml`.

### End-to-end tests (`cypress`)

The e2e specs live in `cypress/e2e/` (`*.cy.{js,ts}`) and run against the Vite dev server at `http://127.0.0.1:5173`
(override it with `CYPRESS_BASE_URL`).
The Cypress binary is downloaded by its install script once its lifecycle script is approved (`pnpm approve-builds`);
start the dev server first:

```sh
pnpm dev              # In a first terminal
pnpm test:e2e         # Headless run
pnpm test:e2e:open    # Interactive runner
```

The download portal (`website/`) is static and served by Wrangler, not Vite. Its spec `cypress/e2e/website.cy.js`
has its own script, which targets `http://127.0.0.1:8787`:

```sh
pnpm web:dev          # In a first terminal
pnpm test:e2e:website # In a second one
```

On Windows, stopping Wrangler can leave a `workerd.exe` process listening on port 8787 that then answers nothing:
end it too (Task Manager, or `Stop-Process -Name workerd`) before starting `web:dev` again.

### Error monitoring

The project uses [Sentry](https://sentry.io) to get readable stack traces in production.

* **Dependencies**: `@sentry/browser` and `tauri-plugin-api` (runtime);
  `@sentry/vite-plugin` and `@sentry/cli` (build).

* **Source maps**: production builds (`NODE_ENV=production`) generate `hidden` source maps
  (`build.sourcemap` in `vite.config.ts`). The `sentryVitePlugin` uploads them to Sentry during `pnpm build`,
  so minified frames are mapped back to the original source. The plugin is disabled in development.

* **Authentication**: the upload needs a Sentry auth token. Create one in Sentry
  (*Settings → Developer Settings → Auth Tokens*) and provide it **without committing it**,
  either through the `SENTRY_AUTH_TOKEN` environment variable
  or a local `.env.sentry-build-plugin` file (already ignored by git):

  ```sh
  SENTRY_AUTH_TOKEN=<your-token>    # .env.sentry-build-plugin
  ```

Without a token, the build still works but the source maps are not uploaded (a warning is printed).

### Website (`Cloudflare Workers`)

The presentation page of [hatmp.com](https://hatmp.com) lives in `website/` (plain HTML, CSS and JS, no build step). It
only offers the downloads: the game cannot be played on the website.

```sh
pnpm dlx wrangler login         # once, to authenticate with Cloudflare
pnpm web:dev                 # local preview (http://localhost:8787)
pnpm web:deploy              # publish to Cloudflare
```

The download buttons use GitHub's "latest release" links, so every release must attach its files under these exact
names:

| Platform | File |
| - | - |
| Windows | `HatMP-windows-x64-setup.exe` |
| Android | `HatMP-android-arm64.apk` |
| Linux | `HatMP-linux-x64.AppImage`, `HatMP-linux-x64.deb`, `HatMP-linux-x64.rpm` |

### Quality checks and agent tooling

```sh
pnpm lint                # ESLint, Stylelint, HTMLHint and markdownlint
pnpm typecheck           # TypeScript
pnpm check:reuse         # REUSE licensing check (needs uv)
pnpm sync-agents         # Regenerate the Codex and Vibe copies of the `.claude/` skills and agents
```

#### Two TypeScript versions

`package.json` installs TypeScript twice, on purpose:

| Dependency | Package | Binary | Used by |
| - | - | - | - |
| `typescript` | `@typescript/typescript6` 6.0.x | `tsc6` | typescript-eslint, which imports `typescript` |
| `typescript7` | `typescript` 7.x | `tsc` | the type check (`pnpm typecheck`) |

TypeScript 7 is the native compiler: it has no JavaScript API, and typescript-eslint needs that API (it declares
`typescript >=4.8.4 <6.1.0`). The `typescript` name is therefore an npm alias of TypeScript 6, while the fast native
compiler is installed under the name `typescript7`.

Do not set `typescript` back to `^7`: ESLint would fail to parse TypeScript files. Once typescript-eslint supports
TypeScript 7, the alias can be dropped and a single `typescript` dependency restored.

The `.claude/` folder is the only source of the skills and agents: `.agents/` and the agent files of `.codex/` and
`.vibe/` are generated by `scripts/sync-agents.js`, so edit `.claude/` and run `pnpm sync-agents`.
The hooks of the three tools run on Node.

## Game assets

The game assets (`resources/`) are **not stored in git**; they are hosted on Cloudflare R2.

## Language

The game is in English only, like the original. Translating it is a large task that is not planned for now.

## Contributing

Issues and pull requests are welcome.

## Credits and license

The original game was developed by **FF5** ([Patreon](https://www.patreon.com/FF5)). This version is developed with
the original developer's permission.

The original game does not provide any license, so **all rights remain with their respective authors**. No open-source
license is granted for the original content (code, story, artwork). Do not redistribute it without the authors' consent.

Only my code and the logo are licensed, under the [Apache License 2.0](LICENSE) (see also [NOTICE](NOTICE)); each of my
files is marked accordingly.
