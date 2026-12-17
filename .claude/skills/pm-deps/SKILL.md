---
name: pm-deps
description: Use when checking outdated dependencies, vulnerabilities, unused or duplicated packages, or planning/performing dependency updates in any JS/TS project, whatever the package manager (npm, pnpm, yarn, bun). Generic, manager-agnostic replacement for a yarn-only deps checker.
---

# Dependency Management (any package manager)

> Package-manager commands below are written as `<pm-…>` tokens (`<pm-run> <script>`, `<pm-exec> <bin>`…): resolve them
> with the table in `CLAUDE.md` (§ Package manager) before running them.

Audits and updates dependencies with the manager the project actually uses.
Commands per manager: skill `pm-commands`. Detection: skill `pm-detect`.

## Workflow

1. **Detect** the manager and the workspace layout (`pm-detect`). In a monorepo, decide the scope: whole repo or one
   package.
2. **Audit**: outdated + vulnerabilities (+ optional unused/duplicates).
3. **Categorize** each update by risk.
4. **Plan** in priority order and ask before applying majors.
5. **Apply** in small batches, validate after each batch.

## 1. Audit

Run, in the workspace root: outdated, then audit (see the table in `pm-commands`). Add where useful:

```bash
<pm-exec> depcheck                 # unused / missing dependencies (any manager)
<pm-exec> knip                     # unused files, exports and dependencies (heavier, needs config)
<pm-exec> npm-check-updates        # lists latest versions incl. majors, without touching files
```

Pitfalls:

- Some managers print a non-zero exit code when something is outdated (`npm outdated`, `pnpm outdated`): not an error.
- Audit output can include dev-only or unreachable vulnerabilities: report whether the package is a `devDependency`
  and whether it reaches the shipped bundle.
- Never run `audit fix --force` without asking: it may apply majors.

## 2. Risk categories

| Category          | Example         | Action                                                |
| ----------------- | --------------- | ----------------------------------------------------- |
| **vulnerability** | any             | Critical/High first, regardless of semver             |
| **patch**         | `1.2.3 → 1.2.4` | Update directly                                       |
| **minor**         | `1.2.x → 1.3.0` | Skim the changelog, then update                       |
| **major**         | `1.x → 2.0.0`   | Read the migration guide, update alone, ask the user  |
| **0.x minor**     | `0.4.x → 0.5.0` | Treat as major                                        |

Group packages that must move together (e.g. `react` + `react-dom` + `@types/react`, `eslint` + its plugins,
`@scope/*` families, `typescript` + `@typescript-eslint/*`).
Pinned/patched dependencies (`overrides`, `resolutions`, `pnpm.overrides`, `patchedDependencies`, `patches/`) need
their pin re-checked on every related update.

## 3. Report format

```text
package-name  [dev|prod]  workspace: <pkg>
  Current  : 1.2.3
  Wanted   : 1.4.0 (in range)   Latest: 2.0.0 (MAJOR)
  Severity : possible breaking changes
  Notes    : <changelog link or "unknown">
  Action   : update alone, read migration guide
```

Final plan, in this order: vulnerabilities → patch → minor → major.

## 4. Apply and validate

Apply one batch, then run what exists in the project (read the `scripts` of `package.json` ; skip missing ones, never invent):

```text
install (reproducible) → typecheck → lint → test → build
```

Then commit the manifest AND the lockfile together. If a batch breaks, bisect: revert the batch, re-apply half.

## Rules

- Do not change the manager, the `packageManager` field or the Node version as a side effect of an update.
- Do not widen version ranges (`^` → `*`) to "fix" a resolution; use `overrides`/`resolutions` only with a comment
  explaining why.
- Report peer-dependency warnings: they often signal a bad major bump.
- For a deep security audit → skill `security-reviewer` (project-specific) or tools like `osv-scanner`.
