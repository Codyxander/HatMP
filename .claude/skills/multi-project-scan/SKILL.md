---
name: multi-project-scan
description: Use when a folder contains several JS/TS projects (sibling repos, apps/ and packages/ folders, a workspace of unrelated projects) and you need to discover them, identify each one's package manager, scripts and framework, or run the same task (install, lint, test, build, outdated) across all of them.
---

# Multi-Project Scan and Batch Tasks

For a folder with several projects, never assume they share a manager. Detect per project (skill `pm-detect`).

## 1. Discover projects

Look for project markers, ignoring dependency and build folders. Prefer the Glob tool:

```text
**/package.json
excluding: node_modules, dist, build, out, .next, .nuxt, .svelte-kit, .turbo, .cache, coverage, .git, .yarn, vendor, target
```

Bash alternative:

```bash
find . -type d \( -name node_modules -o -name .git -o -name dist -o -name build -o -name target \) -prune \
  -o -name package.json -print
```

Then collapse: a `package.json` inside a workspace member belongs to its **workspace root** (the one declaring
`workspaces` / `pnpm-workspace.yaml` / `workspace`): treat the root as the project, list members under it
(skill `pm-workspaces`). Other markers worth recording: `Cargo.toml`, `pyproject.toml`, `go.mod` (mixed repos: report,
do not touch).

## 2. Profile each project

For each project root, collect (read-only):

| Field       | Source                                                                                        |
| ----------- | --------------------------------------------------------------------------------------------- |
| Manager     | `pm-detect` rules (+ version from `packageManager`)                                           |
| Runtime     | `engines.node`, `.nvmrc`, bun presence                                                        |
| Language    | `tsconfig.json` → TypeScript, else JavaScript                                                 |
| Framework   | dependencies: react, vue, svelte, next, nuxt, astro, vite, angular, express, hono, fastify... |
| Scripts     | `scripts` in `package.json`: dev, build, test, lint, typecheck                                |
| Tests       | vitest, jest, playwright, cypress, node:test                                                  |
| Lint/format | eslint, biome, prettier, oxlint                                                               |
| Special     | Tauri (`src-tauri/`), Electron, Docker, `turbo.json`, `nx.json`                               |
| State       | `node_modules` present? lockfile present? git dirty?                                          |

## 3. Present a table

```text
PROJECT           MANAGER      WORKSPACE  FRAMEWORK   SCRIPTS (build/test/lint)   NOTES
apps/web          pnpm 9.12    root       vite+react  yes / yes / yes             turbo
services/api      npm 10       no         fastify     yes / no / yes              no lockfile test
tools/cli         bun 1.1      no         -           no / yes / no
```

## 4. Run a task across projects

Rules:

1. **Ask which task and which projects** (default: all). Destructive or slow tasks (install, build, update) need
   confirmation.
2. For each project, `cd` into its root and use **its own** manager's command (see `pm-commands`). Skip a project
   that lacks the script and report `SKIP (no <task> script)` instead of inventing a command.
3. Run read-only tasks (lint, typecheck, test, outdated, audit) in parallel when the shell allows; run install/build
   sequentially if projects share output folders or heavy resources.
4. Capture exit code and the last lines of output per project; never abort the whole batch because one project fails.
5. If a project belongs to a workspace, run the task from the workspace root with the manager's filter/recursive
   flags, not once per member.

## 5. Report

```text
TASK: test   (6 projects)
  [PASS] apps/web        pnpm test        42s
  [FAIL] services/api    npm test         3 failing (see below)
  [SKIP] tools/cli       no test script
SUMMARY: 4 pass, 1 fail, 1 skip
```

Include the first failing assertion/log lines of each failure, then propose next steps (don't fix unprompted unless
asked).

## Cross-references

- Dependency review of every project → skill `pm-deps`
- Per-project monorepo specifics → `pm-workspaces`
- Switching a project's manager → `pm-migrate`
