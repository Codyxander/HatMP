---
name: deps-checker
description: "Use when checking or updating pnpm or cargo dependencies."
license: Apache-2.0
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Deps Checker

**When to use**: Use when checking or updating dependencies: outdated, vulnerable, unused or duplicated JS/TS packages (bun, npm, pnpm, yarn) and Rust crates (cargo). Triggers on "vérifier les dépendances", "mettre à jour les paquets".

Audits, plans and applies dependency updates for JS/TS packages, whatever the package manager, and for Rust crates.
For a report without any change, the `deps-auditor` agent skill uses the rules below.

## Workflow

1. **Scope**: `js`, `cargo` or `all` (default: `all`; `cargo` only when the project has Rust code). In a monorepo,
   decide between the whole repository and one package.
2. **Detect** the manager from the lockfile (`bun.lock`, `pnpm-lock.yaml`, `yarn.lock`, `package-lock.json`) or the
   `packageManager` field, and use only its commands.
3. **Audit**: outdated and vulnerable, then unused or duplicated if useful.
4. **Categorize** each update by risk.
5. **Plan** in priority order, and ask before applying a major.
6. **Apply** in small batches, and validate after each one.

## HatMP: what to know first

- Three dependency sets: the root `package.json` (pnpm), `worker/package.json` when present (own lockfile) and
  `src-tauri/Cargo.toml`.
- `typescript` must stay on 6.0.x on purpose (typescript-eslint needs its JavaScript API); `@typescript/native` is the
  TypeScript 7 alias used for the type check. If `package.json` has `typescript` on 7.x, report it as a mismatch. A
  blanket `pnpm update --latest` would break this: never run it here.
- `postcss-px-to-viewport-8-plugin` is patched (`patches/`) and pinned to an exact version.
- `overrides` (in `pnpm-workspace.yaml`) pins `glob` and `minimatch`: check whether they are still needed at each related update.
- `src-tauri/Cargo.toml` explains in comments why some crates have features turned off (`tauri-plugin-sentry`,
  `tauri-plugin-updater`): read them before touching those lines.
- Vulnerabilities: `pnpm run security:scan` runs OSV-Scanner, as the CI does (`osv-scanner` must be installed). See
  also `src-tauri/osv-scanner.toml`.

## 1. Audit

### JS / TS (pnpm)

```bash
pnpm outdated             # what has a newer version
pnpm audit                # known vulnerabilities
pnpm view <pkg>           # latest version of one package
pnpm why <pkg>            # who brings this package in
pnpm dlx depcheck            # unused or missing dependencies (downloads a package: ask first)
```

`pnpm dlx knip` also finds unused files and exports, but it is heavier and needs a config.

### Rust (inside the crate folder, e.g. `src-tauri/`)

```bash
cargo outdated --root-deps-only   # needs cargo-outdated (cargo install cargo-outdated)
cargo audit                       # needs cargo-audit (cargo install cargo-audit)
```

If a tool is missing, say so and offer to install it.

Pitfalls:

- `npm outdated` and `pnpm outdated` exit with an error code when something is outdated: not a failure.
- For each vulnerability, say whether the package is a dev dependency and whether it reaches the shipped app.
- Never run `audit fix --force` without asking: it may apply majors.

## 2. Risk categories

| Category | Example | Action |
| --- | --- | --- |
| **vulnerability** | any version | Critical and high first, whatever the semver jump |
| **patch** | `1.2.3 → 1.2.4` | Update directly |
| **minor** | `1.2.x → 1.3.0` | Skim the changelog, then update |
| **major** | `1.x → 2.0.0` | Read the migration guide, update alone, ask the user |
| **0.x minor** | `0.4.x → 0.5.0` | Treat as major |

Packages that move together:

- `@tauri-apps/*` (npm) and `tauri*` (crates): same minor version for a plugin's JS package and its crate
- `@sentry/*` together; `eslint` with its plugins; `vitest` with `@vitest/*`; `typescript` with `typescript-eslint`

Pinned or patched dependencies (`overrides`, `resolutions`, `pnpm.overrides`, `patchedDependencies`, `patches/`) need
their pin or patch re-checked at each version change, or dropped if the fix landed upstream.

## 3. Report

```text
package-name  [dev|prod]  project: <root|worker|src-tauri>
  Current  : 1.2.3
  Wanted   : 1.4.0 (in range)   Latest: 2.0.0 (MAJOR)
  Severity : possible breaking changes
  Notes    : <changelog link or "unknown">
  Action   : update alone, read the migration guide
```

Plan in this order: vulnerabilities, patch, minor, major. Never invent a version, a link or an advisory: if a command
fails, give the error and what was skipped.

## 4. Apply and validate

| Tool | One package | All, within ranges | Major |
| --- | --- | --- | --- |
| pnpm | `pnpm update <pkg>` | `pnpm update` (`--interactive` to pick) | `pnpm add <pkg>@<version>` (`-D` for a dev dependency) |
| cargo | `cargo update -p <crate>` | `cargo update` | edit `Cargo.toml`, then `cargo update` |

After each batch, run what exists (never invent a script):

```bash
pnpm install --frozen-lockfile
pnpm run typecheck && pnpm run lint && pnpm run lint:ts && pnpm run test:coverage
pnpm run build            # uploads source maps to Sentry when a token exists: tell the user first
pnpm run test:e2e         # needs `pnpm run dev` in another terminal
cargo build              # in src-tauri/, when a crate changed
```

If a batch breaks something, revert it and re-apply half of it to find the culprit.

## Rules

- Commit the manifest and its lockfile (`pnpm-lock.yaml`, `Cargo.lock`) together: a version yanked later stays installable
  from a lockfile, not from a fresh resolution.
- Do not change the package manager, `packageManager`, `engines` or the Rust version as a side effect.
- Do not widen a range (`^` to `*`) to fix a resolution. An override needs a written reason.
- Report peer-dependency warnings: they often reveal a bad major update.

## Related skills and agents

- Security audit of the code: `security-reviewer` agent skill
- Release build after the updates: `build-release`
