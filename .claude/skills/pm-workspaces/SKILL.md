---
name: pm-workspaces
description: Use when working in a monorepo or multi-package JS/TS repository - declaring workspaces, running a script in one/all packages, filtering, adding a dependency to a single package, linking internal packages, or using Turborepo/Nx - with npm, pnpm, yarn or bun workspaces.
---

# Workspaces and Monorepos

Detect the manager and the root first (skill `pm-detect`). **Run workspace commands from the workspace root.**

## Declaring workspaces

| Manager        | Where                                                                   |
| -------------- | ----------------------------------------------------------------------- |
| npm, yarn, bun | `"workspaces": ["packages/*", "apps/*"]` in the root `package.json`     |
| pnpm           | `pnpm-workspace.yaml` → `packages: ['packages/*', 'apps/*']`            |

The root `package.json` of a monorepo is usually `"private": true`.

## Commands

| Operation                  | npm                                                                 | pnpm                                   | yarn classic                     | yarn berry                                   | bun                                    |
| -------------------------- | ------------------------------------------------------------------- | -------------------------------------- | -------------------------------- | -------------------------------------------- | -------------------------------------- |
| Run script in one package  | `npm run <s> -w <pkg>`                                              | `pnpm --filter <pkg> <s>`              | `yarn workspace <pkg> <s>`       | `yarn workspace <pkg> <s>`                   | `bun run --filter <pkg> <s>`           |
| Run script in all packages | `npm run <s> --workspaces --if-present`                             | `pnpm -r <s>`                          | `yarn workspaces run <s>`        | `yarn workspaces foreach -A run <s>`         | `bun run --filter '*' <s>`             |
| Add dep to one package     | `npm i <dep> -w <pkg>`                                              | `pnpm --filter <pkg> add <dep>`        | `yarn workspace <pkg> add <dep>` | `yarn workspace <pkg> add <dep>`             | `bun add <dep>` inside the package dir |
| Add dep to the root        | `npm i -D <dep> -w`  (root: `-W` n/a; use `npm i -D <dep>` at root) | `pnpm add -Dw <dep>`                   | `yarn add -DW <dep>`             | `yarn add -D <dep>` at root                  | `bun add -d <dep>` at root             |
| List workspaces            | `npm query .workspace`                                              | `pnpm ls -r --depth -1`                | `yarn workspaces info`           | `yarn workspaces list`                       | `bun pm ls --all` (or read config)     |
| Only changed packages      | n/a                                                                 | `pnpm --filter '...[origin/main]' <s>` | n/a                              | `yarn workspaces foreach --since -A run <s>` | `bun run --filter` + git (manual)      |

Filter syntax cheats (pnpm): `--filter pkg`, `--filter "./apps/*"`, `--filter "@scope/*"`, `--filter pkg...`
(pkg and its dependencies), `--filter ...pkg` (pkg and its dependents), `--filter '!pkg'` (exclude).
Bun uses glob on package names (`--filter 'app-*'`). If a flag does not exist in the installed version, check
`<pm> <cmd> --help`.

## Internal dependencies

| Manager     | How a package depends on a sibling                                       |
| ----------- | ------------------------------------------------------------------------ |
| pnpm        | `"@scope/lib": "workspace:*"` (use `workspace:^` to publish a range)     |
| yarn berry  | `"@scope/lib": "workspace:*"`                                            |
| bun         | `"@scope/lib": "workspace:*"`                                            |
| npm, yarn 1 | `"@scope/lib": "*"` or the exact version; the workspace is symlinked     |

Rules: the sibling's `name` must match; build order matters (a package consumed as compiled output must be built
first, which is what Turborepo/Nx `dependsOn: ["^build"]` is for).

## Orchestrators

If `turbo.json` exists: `turbo run build --filter=<pkg>...` (through the manager: `pnpm turbo run build`,
`npx turbo run build`).
If `nx.json` exists: `nx run <project>:<target>`, `nx affected -t test`, `nx run-many -t build`.
Prefer them over a hand-written loop: they know the dependency graph and cache results. `lerna.json` projects:
`lerna run <script>`.

## Good practices

- One lockfile, at the root. A nested lockfile in a package is a smell.
- Shared devDependencies (typescript, eslint, prettier, vitest) at the root; runtime deps in the package that needs
  them.
- Align versions of a dependency used by several packages (`pnpm up -r <dep>`, `syncpack`, or the catalog:
  pnpm `catalog:` in `pnpm-workspace.yaml`, bun `catalog` in `package.json`).
- Hoisting surprises: pnpm is strict (no phantom dependencies) — a missing import means a missing declared dependency.
- Do not run `npm install` inside a sub-package of a pnpm/yarn/bun monorepo.

## Cross-references

- Several independent repos/folders (not a workspace) → skill `multi-project-scan`
- Commands outside workspaces → `pm-commands`
