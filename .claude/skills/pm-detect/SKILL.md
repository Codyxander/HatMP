---
name: pm-detect
description: Use first, before running any install/add/run/audit command in a JS/TS project - detects which package manager (npm, pnpm, yarn classic/berry, bun) and which workspace layout a project uses, so the right commands are chosen. Triggers on "quel gestionnaire de paquets", "which package manager", "npm ou yarn ou pnpm", or any command that depends on the package manager.
---

# Package Manager Detection

Never assume `npm`. Detect the package manager of the target project, then use the matching commands
(see skill `pm-commands`). Running the wrong manager creates a second lockfile and can silently change versions.

## Detection order (first match wins)

1. **User instruction or project docs** (`README`, `CONTRIBUTING`, `CLAUDE.md`) that name a manager. In this repository
   `CLAUDE.md` (§ Package manager) is the single source of truth: it names the manager and maps the `<pm-…>`
   tokens used by the skills and agents to real commands. If another signal disagrees with it, report the conflict.
2. **`packageManager` field** in `package.json` (Corepack format `name@version`, e.g. `pnpm@9.12.0`, `yarn@4.5.0`).
   Also check `devEngines.packageManager` (newer npm field).
3. **Lockfile** in the project root (or the workspace root for a monorepo):

| File                                       | Manager                    |
| ------------------------------------------ | -------------------------- |
| `package-lock.json`, `npm-shrinkwrap.json` | npm                        |
| `pnpm-lock.yaml`                           | pnpm                       |
| `yarn.lock`                                | yarn (classic or berry)    |
| `bun.lock` (text) or `bun.lockb` (binary)  | bun                        |

1. **Config files**: `pnpm-workspace.yaml` (pnpm), `.yarnrc.yml` / `.yarn/` (yarn berry), `.yarnrc` (yarn classic),
   `bunfig.toml` (bun), `.npmrc` (npm or pnpm).
2. **Nothing found**: ask the user. Default suggestion: npm for maximum compatibility; do not create a lockfile
   with a manager the user did not choose.

## Distinguishing yarn classic (1.x) from berry (2+)

Berry if any of: `.yarnrc.yml` exists, `.yarn/releases/` exists, `packageManager` is `yarn@2+`, or
`yarn --version` run inside the project prints `2.x`+. Otherwise classic. Commands differ (see `pm-commands`):
`yarn audit` vs `yarn npm audit`, `--frozen-lockfile` vs `--immutable`, `yarn upgrade` vs `yarn up`.

## Conflicts

Several lockfiles at once = a problem to report, not to guess around. Say which one is most recent
(`git log -1 --format=%cd -- <lockfile>`) and which one the `packageManager` field / CI uses.
Do not delete a lockfile without asking.

## Also detect

- **Workspace root**: `workspaces` in `package.json` (npm, yarn, bun), `pnpm-workspace.yaml` (pnpm).
  Walk up from the current folder: run commands from the root unless the task is local to a package.
- **Task orchestrator on top**: `turbo.json` (Turborepo), `nx.json` (Nx), `lerna.json`, `rush.json`. Prefer its
  commands for cross-package tasks when it is configured.
- **Runtime/manager versions**: `.nvmrc`, `.node-version`, `.tool-versions`, `engines`, `volta` in `package.json`.
- **Is the manager installed?** `<pm> --version`. For pnpm/yarn, `corepack enable` may be needed (on recent Node
  versions Corepack may need `npm i -g corepack` first).

## Output

Report in one block, then proceed:

```text
Project  : <path>
Manager  : pnpm 9.12.0 (source: packageManager field)
Workspace: yes (pnpm-workspace.yaml, 7 packages)
Orchestr.: turbo
Warnings : yarn.lock also present (stale?)
```

## Quick detection script (bash)

```bash
d="${1:-.}"
if   [ -f "$d/pnpm-lock.yaml" ] || [ -f "$d/pnpm-workspace.yaml" ]; then echo pnpm
elif [ -f "$d/bun.lock" ] || [ -f "$d/bun.lockb" ]; then echo bun
elif [ -f "$d/yarn.lock" ]; then { [ -f "$d/.yarnrc.yml" ] && echo yarn-berry; } || echo yarn-classic
elif [ -f "$d/package-lock.json" ] || [ -f "$d/npm-shrinkwrap.json" ]; then echo npm
else echo unknown; fi
```

(The `packageManager` field takes priority over this script: read it first.)
