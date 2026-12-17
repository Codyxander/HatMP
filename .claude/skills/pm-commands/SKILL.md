---
name: pm-commands
description: Use when you need the exact command for an operation (install, add, remove, run a script, run a binary, update, audit, why, publish, CI install) for npm, pnpm, yarn (classic or berry), or bun. Cheatsheet that translates any operation between package managers.
---

# Package Manager Command Cheatsheet

Detect the manager first (skill `pm-detect`), then pick the column. Verify version-dependent commands
with `<pm> <command> --help` when in doubt: Bun gained several of these recently.

## Install and CI

| Operation         | npm                 | pnpm                             | yarn classic                     | yarn berry                           | bun                                           |
| ----------------- | ------------------- | -------------------------------- | -------------------------------- | ------------------------------------ | --------------------------------------------- |
| Install           | `npm install`       | `pnpm install`                   | `yarn install`                   | `yarn install`                       | `bun install`                                 |
| Reproducible (CI) | `npm ci`            | `pnpm install --frozen-lockfile` | `yarn install --frozen-lockfile` | `yarn install --immutable`           | `bun install --frozen-lockfile` (or `bun ci`) |
| Production only   | `npm ci --omit=dev` | `pnpm install --prod`            | `yarn install --production`      | `yarn workspaces focus --production` | `bun install --production`                    |

## Dependencies

| Operation     | npm                    | pnpm                | yarn (both)                                          | bun                |
| ------------- | ---------------------- | ------------------- | ---------------------------------------------------- | ------------------ |
| Add           | `npm install <pkg>`    | `pnpm add <pkg>`    | `yarn add <pkg>`                                     | `bun add <pkg>`    |
| Add (dev)     | `npm install -D <pkg>` | `pnpm add -D <pkg>` | `yarn add -D <pkg>`                                  | `bun add -d <pkg>` |
| Remove        | `npm uninstall <pkg>`  | `pnpm remove <pkg>` | `yarn remove <pkg>`                                  | `bun remove <pkg>` |
| Exact version | `npm install -E <pkg>` | `pnpm add -E <pkg>` | `yarn add -E <pkg>`                                  | `bun add -E <pkg>` |
| Why installed | `npm explain <pkg>`    | `pnpm why <pkg>`    | `yarn why <pkg>`                                     | `bun why <pkg>`    |
| List tree     | `npm ls`               | `pnpm ls`           | classic `yarn list`, berry n/a (use `yarn info -AR`) | `bun pm ls`        |
| Dedupe        | `npm dedupe`           | `pnpm dedupe`       | berry `yarn dedupe`; classic: none                   | none               |

## Outdated, update, audit

| Operation        | npm                                     | pnpm                   | yarn classic            | yarn berry                                             | bun                   |
| ---------------- | --------------------------------------- | ---------------------- | ----------------------- | ------------------------------------------------------ | --------------------- |
| Outdated         | `npm outdated`                          | `pnpm outdated`        | `yarn outdated`         | `yarn upgrade-interactive` (or plugin `yarn outdated`) | `bun outdated`        |
| Update in range  | `npm update`                            | `pnpm update`          | `yarn upgrade`          | `yarn up '*'`                                          | `bun update`          |
| Update to latest | `npx npm-check-updates -u` then install | `pnpm update --latest` | `yarn upgrade --latest` | `yarn up <pkg>@latest`                                 | `bun update --latest` |
| Audit            | `npm audit`                             | `pnpm audit`           | `yarn audit`            | `yarn npm audit`                                       | `bun audit`           |
| Audit fix        | `npm audit fix`                         | `pnpm audit --fix`     | n/a (manual)            | n/a (manual)                                           | n/a                   |

`bun audit` is recent: if missing, fall back to `npm audit --package-lock-only` on a generated
lockfile or a tool such as `osv-scanner`.

## Scripts and binaries

| Operation               | npm                     | pnpm                        | yarn classic      | yarn berry                       | bun                  |
| ----------------------- | ----------------------- | --------------------------- | ----------------- | -------------------------------- | -------------------- |
| Run a script            | `npm run <s>`           | `pnpm <s>` / `pnpm run <s>` | `yarn <s>`        | `yarn <s>`                       | `bun run <s>`        |
| Pass args to the script | `npm run <s> -- --flag` | `pnpm <s> --flag`           | `yarn <s> --flag` | `yarn <s> --flag`                | `bun run <s> --flag` |
| Run a local binary      | `npx <bin>`             | `pnpm exec <bin>`           | `yarn <bin>`      | `yarn exec <bin>` / `yarn <bin>` | `bunx <bin>`         |
| One-off remote package  | `npx <pkg>`             | `pnpm dlx <pkg>`            | `npx <pkg>`       | `yarn dlx <pkg>`                 | `bunx <pkg>`         |
| Run a file              | `node file.js`          | `node file.js`              | `node file.js`    | `node file.js`                   | `bun file.ts`        |
| List scripts            | `npm run`               | `pnpm run`                  | `yarn run`        | `yarn run`                       | `bun run`            |

Notes:

- `npm run`, `yarn run` etc. only exist for the scripts of `package.json`.
- Pre/post hooks (`prepublish`, `pretest`...) run for npm; pnpm does not run `pre`/`post` for custom scripts by
  default; Bun and Yarn berry have their own rules. Do not rely on them across managers.

## Publish and misc

| Operation      | npm                       | pnpm                | yarn classic            | yarn berry            | bun                 |
| -------------- | ------------------------- | ------------------- | ----------------------- | --------------------- | ------------------- |
| Publish        | `npm publish`             | `pnpm publish`      | `yarn publish`          | `yarn npm publish`    | `bun publish`       |
| Pack (dry run) | `npm pack --dry-run`      | `pnpm pack`         | `yarn pack`             | `yarn pack`           | `bun pm pack`       |
| Link locally   | `npm link`                | `pnpm link`         | `yarn link`             | `yarn link`           | `bun link`          |
| Cache clean    | `npm cache clean --force` | `pnpm store prune`  | `yarn cache clean`      | `yarn cache clean`    | `bun pm cache rm`   |
| Global install | `npm i -g <pkg>`          | `pnpm add -g <pkg>` | `yarn global add <pkg>` | n/a (use `dlx`)       | `bun add -g <pkg>`  |
| Info on a pkg  | `npm view <pkg>`          | `pnpm view <pkg>`   | `yarn info <pkg>`       | `yarn npm info <pkg>` | `bun pm view <pkg>` |

## Lockfile and config files (never hand-edit lockfiles)

| Manager      | Lockfile                    | Config                          |
| ------------ | --------------------------- | ------------------------------- |
| npm          | `package-lock.json`         | `.npmrc`                        |
| pnpm         | `pnpm-lock.yaml`            | `.npmrc`, `pnpm-workspace.yaml` |
| yarn classic | `yarn.lock`                 | `.yarnrc`                       |
| yarn berry   | `yarn.lock`                 | `.yarnrc.yml`, `.yarn/`         |
| bun          | `bun.lock` (or `bun.lockb`) | `bunfig.toml`                   |

## Rules

- One manager per project. Never mix `npm install` into a pnpm project, even "just once".
- Commit the lockfile with the change that caused it.
- In CI and in Dockerfiles, always use the reproducible install, never the plain one.
- For monorepo commands (filtering, recursive) → skill `pm-workspaces`.
