# AGENTS.md

Instructions for AI agents working on this repository.

## Project Overview

**HatMP** is an adult video game (18+) built with **Tauri v2**, **Bun**, **Vite**, and **TypeScript**. The game follows the story of a protagonist who changes sex. Available on Windows (.exe), Android (.apk), and Linux (.deb, .rpm, .AppImage).

### Tech Stack

| Layer | Technology |
|-------|-----------|
| Package Manager | Bun 1.4.5 |
| Frontend Framework | Vite + TypeScript + vanilla JS/TS |
| Desktop/App | Tauri v2 (Rust backend) |
| CSS | SCSS with PostCSS |
| Testing | Vitest (unit), Cypress + Playwright (E2E) |
| Monitoring | Sentry |
| CI/CD | GitHub Actions |
| Deployment | Cloudflare Workers (website/), Cloudflare R2 (game assets) |
| Linting | ESLint, Stylelint, HTMLHint |

## Essential Commands

### Development

```sh
bun install                 # Install dependencies (patches applied automatically)
bun run dev                 # Start Vite dev server (web only, port 5173)
bun run tauri:dev           # Start Tauri desktop app in dev mode
```

### Building

```sh
bun run build               # Production web build (outputs to dist/)
bun run tauri:build         # Build installer for current platform
bun run tauri:build:linux   # Build Linux packages (.deb, .rpm, .AppImage)
bun run tauri:android:build # Build Android APK (aarch64)
```

### Testing

```sh
bun run test                # Run unit tests (Vitest)
bun run test:coverage       # Run tests with coverage report
bun run test:e2e            # Run Cypress E2E tests (requires dev server)
bun run test:e2e:open       # Open Cypress interactive runner
bun run test:e2e:playwright # Run Playwright E2E tests
bun run test:e2e:website    # Run Cypress tests for website/ portal
```

### Code Quality

```sh
bun run lint                # Run all linters (JS, CSS, HTML)
bun run lint:js             # ESLint only
bun run lint:css            # Stylelint only
bun run lint:html           # HTMLHint only
bun run lint:fix            # Auto-fix linting issues
bun run typecheck           # TypeScript type checking
```

### Website (Cloudflare Workers)

```sh
bun run web:dev             # Local preview (port 8787)
bun run web:deploy          # Deploy to Cloudflare
```

### Utilities

```sh
bun run sync-agents         # Regenerate .agents/, .codex/, .vibe/ from .claude/
bun run package:assets      # Package game assets
bun run updater:manifest    # Generate updater manifest
```

## Project Structure

```
├── src/                    # Frontend source code
│   ├── main.ts             # Main entry point
│   ├── game-entry.ts       # Game initialization
│   ├── settings.ts         # Settings management
│   ├── js/                 # JavaScript modules
│   ├── ts/                 # TypeScript modules
│   ├── tauri/              # Tauri API wrappers
│   ├── scss/               # SCSS stylesheets
│   ├── legacy/             # Legacy code (do not modify unless necessary)
│   └── types/              # TypeScript type definitions
├── src-tauri/              # Rust backend (Tauri)
│   ├── src/                # Rust source code
│   ├── capabilities/       # Tauri capability/ACL files
│   ├── plugins/            # Custom Tauri plugins
│   ├── tauri.conf.json     # Tauri configuration
│   └── Cargo.toml          # Rust dependencies
├── website/                # Static download portal (Cloudflare Workers)
├── worker/                 # Cloudflare Worker configuration
├── resources/              # Game assets (NOT in git, hosted on R2)
├── public/                 # Static public assets
├── scripts/                # Build and utility scripts
├── cypress/                # Cypress E2E tests
├── playwright/             # Playwright E2E tests
├── __tests__/              # Vitest unit tests
├── .claude/                # Source of truth for AI agent skills/agents
├── .github/workflows/      # CI/CD pipelines
└── patches/                # Bun patch files for dependencies
```

## Code Conventions

### TypeScript/JavaScript

- Use **TypeScript** for new code (`.ts` files)
- Use **ES modules** (`import`/`export`)
- Follow the existing code style (enforced by ESLint)
- Avoid modifying `src/legacy/` unless absolutely necessary
- Use `src/tauri/` wrappers for Tauri API calls, not direct imports

### CSS/SCSS

- Use **SCSS** syntax (`.scss` files)
- Follow BEM methodology where applicable
- Enforced by Stylelint with `stylelint-config-standard-scss`
- PostCSS processes `px` to `viewport` units (see `postcss-px-to-viewport-8-plugin`)

### Rust (Tauri backend)

- Follow Rust best practices and `cargo` conventions
- Keep commands in `src-tauri/src/` organized by feature
- Validate all inputs from frontend via Tauri commands
- Use capabilities system for permission management

### File Naming

- TypeScript/JavaScript: `camelCase.ts` or `camelCase.js`
- SCSS: `kebab-case.scss`
- Rust: `snake_case.rs`
- Tests: `*.test.ts` (unit), `*.cy.ts` (Cypress E2E)

## Important Notes

### Two TypeScript Versions

The project intentionally installs TypeScript twice:

| Dependency | Package | Purpose |
|-----------|---------|---------|
| `typescript` | `typescript` 6.0.x | Used by typescript-eslint (needs JS API) |
| `typescript7` | `typescript` 7.x (npm alias) | Native compiler for `bun run typecheck` |

**Do not** change `typescript` to `^7` — ESLint would fail. The alias exists because TypeScript 7 is the native Go compiler without a JavaScript API.

### Game Assets

- Game assets in `resources/` are **NOT stored in git**
- They are hosted on **Cloudflare R2**
- Use `bun run package:assets` to package them
- Use `bun run sync-assets-check` (via agent) to verify sync with R2

### Sentry Configuration

- Production builds generate hidden source maps
- Source maps are uploaded to Sentry during `bun run build`
- Requires `SENTRY_AUTH_TOKEN` environment variable or `.env.sentry-build-plugin` file
- Without token: build succeeds but source maps are not uploaded

### Tauri Security

- CSP is configured in `src-tauri/tauri.conf.json`
- Capabilities in `src-tauri/capabilities/*.json` control permissions
- Asset protocol enabled with scope: `$APPLOCALDATA/**`
- Always validate inputs in Rust commands
- Use the capability audit skill when adding new Tauri commands

### Website Deployment

- The download portal (`website/`) is static HTML/CSS/JS
- Served by Cloudflare Workers via Wrangler
- Download buttons use GitHub "latest release" links
- Release files must use exact names (see README.md for table)

### AI Agent Configuration

- `.claude/` is the **source of truth** for skills and agents
- `.agents/`, `.codex/`, `.vibe/` are **generated** by `scripts/sync-agents.js`
- Edit files in `.claude/` then run `bun run sync-agents`
- Trigger phrases in skill/agent descriptions may be in French (user's language)

## Git Workflow

### Branch Strategy

- Main branch: `main`
- Create feature branches from `main`
- PRs target `main`

### Commit Convention

This project follows **Conventional Commits**:

```
<type>(<scope>): <description>
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `ci`

Examples:
- `feat(tauri): add updater plugin configuration`
- `fix(e2e): resolve cypress test flakiness`
- `chore(deps): update bun to 1.4.5`

### Pre-commit Checks

Before committing, ensure:

```sh
bun run lint        # All linters pass
bun run typecheck   # TypeScript compiles
bun run test        # Unit tests pass
```

For E2E changes, also run:

```sh
bun run dev         # Terminal 1: start dev server
bun run test:e2e    # Terminal 2: run Cypress tests
```

## CI/CD Pipeline

GitHub Actions workflows in `.github/workflows/`:

| Workflow | Trigger | Description |
|----------|---------|-------------|
| `sonarqube.yml` | Push/PR to main | Code quality analysis |
| `e2e.yml` | Push/PR to main | Cypress + Playwright tests |
| `osv-scanner.yml` | PR/push/schedule | Dependency vulnerability scanning |
| `dependabot.yml` | Schedule | Automated dependency updates |

### CI Environment Notes

- Bun version is read from `package.json` `packageManager` field
- Dependencies installed with `bun install --frozen-lockfile --ignore-scripts`
- Cypress binary cached between runs
- SonarQube reads the git history through its SCM integration (the repository uses the SHA-1 object format)

## Common Tasks

### Adding a new Tauri command

1. Add Rust function in `src-tauri/src/`
2. Register command in `src-tauri/src/lib.rs`
3. Add permission to `src-tauri/capabilities/*.json`
4. Create wrapper in `src/tauri/`
5. Run `bun run tauri:dev` to test
6. Run security audit skill if handling user input

### Adding a new E2E test

1. Create test file in `cypress/e2e/` or `playwright/`
2. Follow Page Object Model pattern
3. Run locally: `bun run test:e2e` or `bun run test:e2e:playwright`
4. Ensure CI passes

### Updating dependencies

```sh
bun update                    # Update all dependencies
bun update <package>          # Update specific package
bun run deps-check            # Check for outdated deps (via agent)
```

After updating, verify:
- `bun run lint` passes
- `bun run typecheck` passes
- `bun run test` passes
- CI workflows succeed

### Creating a release

1. Update version in `package.json` and `src-tauri/tauri.conf.json`
2. Run `bun run build` to verify build
3. Run `bun run tauri:build` for current platform
4. Run platform-specific builds (Linux, Android)
5. Run `bun run updater:manifest` to generate update manifest
6. Run `bun run release:rename` to rename assets correctly
7. Create GitHub release with generated artifacts

## Troubleshooting

### Bun install issues

```sh
rm -rf node_modules bun.lock
bun install
```

### Tauri dev not working

- Ensure Vite dev server is running: `bun run dev`
- Check Tauri prerequisites for your OS
- Clear Tauri cache: `cargo clean` in `src-tauri/`

### Cypress tests failing

- Ensure dev server is running on port 5173
- Check `cypress.config.ts` for `baseUrl`
- Clear Cypress cache: `bun run cypress cache clear`

### TypeScript errors

- Run `bun run typecheck` for detailed errors
- Ensure `typescript7` is used (not `typescript` ^7)
- Check `tsconfig.json` configuration

## Resources

- [Tauri v2 Documentation](https://v2.tauri.app)
- [Bun Documentation](https://bun.sh/docs)
- [Vite Documentation](https://vite.dev)
- [Cypress Documentation](https://docs.cypress.io)
- [Playwright Documentation](https://playwright.dev)
- [Sentry Documentation](https://docs.sentry.io)
