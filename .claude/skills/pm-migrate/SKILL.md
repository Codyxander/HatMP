---
name: pm-migrate
description: Use when switching a JS/TS project from one package manager to another (npm, pnpm, yarn classic/berry, bun) - converts the lockfile, updates scripts, CI, Dockerfiles, docs and the packageManager field, and checks that nothing regressed. Triggers on "migrer vers pnpm", "passer à bun", "switch from yarn to npm", "migrate to bun".
---

# Package Manager Migration

Changing manager is a project-wide decision: **confirm source and target with the user**, and do it in a dedicated
branch/commit. Detect the current state first (skill `pm-detect`). Translate commands with `pm-commands`.

## Workflow

### 1. Inventory (read-only)

Search every place that names the old manager:

- `package.json`: `scripts` (e.g. `"build": "yarn clean && yarn tsc"`), `packageManager`, `engines`, `workspaces`,
  `resolutions`/`overrides`
- Lockfile and manager config: `.npmrc`, `.yarnrc(.yml)`, `.yarn/`, `pnpm-workspace.yaml`, `bunfig.toml`
- CI: `.github/workflows/*`, `.gitlab-ci.yml`, `azure-pipelines.yml`, `.circleci/` (setup actions, caches keyed on the
  lockfile)
- Containers: `Dockerfile*`, `docker-compose*`, devcontainer
- Git hooks: `.husky/`, `lefthook.yml`, `.lintstagedrc`, `simple-git-hooks`
- Docs: `README`, `CONTRIBUTING`, `CLAUDE.md`, `.claude/` skills and agents that hardcode commands
- Other tooling: `renovate.json`/`dependabot.yml`, `turbo.json`, `.gitignore`, `.dockerignore`, IDE tasks

Use Grep with the old manager's name, and report the list before editing.

### 2. Convert the lockfile (keeps resolved versions where possible)

| From → To       | Command                                                                                             |
| --------------- | --------------------------------------------------------------------------------------------------- |
| npm/yarn → pnpm | `pnpm import` (reads `package-lock.json` / `yarn.lock`), then `pnpm install`                        |
| anything → bun  | `bun install` (Bun reads existing `package-lock.json`/`yarn.lock`/`pnpm-lock.yaml` and migrates it) |
| anything → npm  | delete old lockfile, `npm install` (versions re-resolve; review the diff)                           |
| anything → yarn | `yarn import` (classic, from package-lock) or `yarn install` (berry migrates yarn.lock)             |

When no converter exists, versions re-resolve: run the full test suite and compare `outdated` before/after.
Delete the old lockfile **only after** the new one installs cleanly, and tell the user first.

### 3. Rewrite

- `packageManager` field → new manager and exact version (`pnpm@9.x.y`). Remove it if the target is bun and the
  team does not use Corepack.
- Scripts: replace `yarn x`/`npm run x` calls inside scripts; replace `npx` with `pnpm exec`/`bunx`; fix `--` arg
  forwarding differences.
- Overrides: `resolutions` (yarn) ↔ `overrides` (npm) ↔ `pnpm.overrides` (in `package.json` or `pnpm-workspace.yaml`) ↔
  bun `overrides`.
- Workspaces: see `pm-workspaces` (pnpm needs `pnpm-workspace.yaml`; replace internal versions with `workspace:*` where
  appropriate).
- `.npmrc` / registry auth: translate (`.yarnrc.yml` `npmRegistries` ↔ `.npmrc`). **Never print or commit tokens.**
- CI: replace setup steps (`pnpm/action-setup`, `oven-sh/setup-bun`, or Corepack), the cache key
  (new lockfile),
  the install command (reproducible variant) and every `run:` line.
- Docker: base image / Corepack step, `COPY` of the new lockfile, reproducible install, cache mounts.
- Hooks, docs, `.gitignore` (`.yarn/*`, `node_modules`), renovate/dependabot ecosystem.

### 4. Verify

```text
clean install (rm -rf node_modules, then reproducible install) → typecheck → lint → test → build → dev server starts
```

Compare the resolved versions of top-level dependencies before/after; unexpected major jumps = stop and report.
Check lifecycle scripts (postinstall) still run: pnpm and bun block dependency install scripts by default
(`pnpm approve-builds` / `trustedDependencies` in `package.json` for bun).

### 5. Report

List the changed files, the removed files, the commands the team must now use, and the risks that remain
(phantom dependencies surfacing with pnpm, native modules, CI cache invalidation).

## Rules

- Ask before deleting a lockfile, `node_modules` or changing CI.
- One target manager. Do not leave two lockfiles.
- Do not upgrade dependencies in the same commit as the migration.
