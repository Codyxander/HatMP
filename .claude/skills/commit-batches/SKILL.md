---
name: commit-batches
description: Use when many files are waiting to be committed (untracked or modified) and they must be committed in small verified batches, so that every commit on the repository stays cloneable and buildable. Triggers on "commit par lots", "commiter par petits paquets", "vérifier avant de commiter", "le dépôt ne doit pas casser au clone".
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Commit in verified batches

Split the pending files into small batches, check each batch, and commit a batch only if **all** its
files pass **all** the checks. A failed batch is never committed, not even partially: a broken commit
would make the repository unusable after a `git clone`.

## Non-negotiable rules

- A batch is committed whole or not at all. Never a commit "without the failing file".
- No workaround: no `--no-verify`, no disabled lint rule, no `// eslint-disable` added to make a batch
  pass, unless the user explicitly asks.
- A check tool that cannot be found (`node_modules` missing) is a **failure**, not a success. Report
  the missing tool and do not commit the batch until it is available.
- A failed batch blocks the following batches that depend on it. When in doubt, stop at the first failure.
- No `git push`. The skill commits locally only.
- Code fixes are not part of this skill: the failure is reported, the user (or the main agent) fixes it,
  then the batch is rerun.

## Where the check script is

`check-batch.mjs` is in the `scripts/` folder next to this SKILL.md. Below, `<skill-dir>` is
`.claude/skills/commit-batches` (from the repository root). Run the command from inside the repository: the script finds the repository root itself. If the script
cannot be reached from where the repository is, stop and say so: do not commit without the check.

## Procedure

1. **Inventory**: `git status --porcelain -uall`. Ignored files (`.gitignore`) do not show up;
   never force them with `git add -f`.
2. **Split into batches** (see "Building the batches"): 5 to 15 files per batch.
3. **For each batch, in order**:
   1. Run `node "<skill-dir>/scripts/check-batch.mjs" [--tests] <batch files>`.
   2. Exit 0 → continue. Exit 1 → **do not commit**, note the errors, go to "Batch failure".
   3. Quick review by the agent (see "Review"): no stray file in the batch.
   4. Stage **only** the batch files: `git add -- <batch files>`. Check with
      `git diff --cached --name-only` that the index holds exactly the batch (otherwise `git restore --staged`
      on the extra files, which deletes nothing from disk).
   5. Commit with a Conventional Commits message (see "Message"). If a git hook refuses the
      commit, it did not happen: treat it as a batch failure.
   6. Check: `git status --porcelain -- <batch files>` must be empty.
4. **Final report**: table batch → files → result (committed, failed, not processed) with the errors.

## Use from a terminal (without an agent)

`node "<skill-dir>/scripts/check-batch.mjs" --staged` (or no argument) checks the git
index. This repository has no `check:staged` script and no `.githooks/` folder, so nothing runs it
automatically on `git commit`: run it by hand before committing.

Licences are a separate check: the project follows REUSE (`REUSE.toml`, `LICENSES/`). In an agent session, the
`pre-commit-reuse` hook runs `reuse lint` on the whole working tree and refuses the commit if it fails. From a
terminal, run it by hand: `uvx --from "reuse[charset-normalizer]" reuse lint`. A new file needs the SPDX header,
or an entry in `REUSE.toml` if it cannot carry a comment.

## What `check-batch.mjs` checks

| Check | Detail |
| --- | --- |
| Integrity | files present, < 90 MB, no `.env` / private key / token |
| `eslint` | `.js .mjs .cjs .ts .mts .cts` (`src/legacy/**` is excluded by `eslint.config.js`, so it is not linted) |
| `stylelint` | `.css .scss` |
| `htmlhint` | `.html` |
| JSON | `.json` parsable |
| Local references | relative `import`, `src=`, `href=`, `@use`: the target must be **in the batch or already in `HEAD`** |
| Typecheck | `tsc --noEmit`; only errors located in the batch files block (`--no-typecheck` to skip it). The script runs the `typescript` package (6.x), so also run `pnpm run typecheck` once before the first batch |
| Related tests | `vitest related --run` (only with `--tests`) |

Files inside a `templates/` folder (templates with `__PLACEHOLDERS__`) only go through the integrity
check: no lint, no JSON validity, no local references.

The local-reference check is the one that protects against a broken clone: a file that imports a module
not committed yet passes lint on its own, but crashes after `git clone`. Game assets under `images/`
are synced from Cloudflare R2 and intentionally excluded from Git, so those references are allowed.
Aliases (`@tauri`, `@ts/`, `@js/`, `@scss/`, `@/`) and registry packages are not resolved by the script: check them
by hand (`vite.config.ts`, `tsconfig.json`) when the batch uses them.

## Building the batches

- **Consistency first**: one batch = one functional unit (an HTML page and its scripts/styles, a
  `src/js/` module with its test, helper and fixture, a config file and what it drives).
- **Dependencies first**: commit first the files the others depend on (root config, `package.json`,
  `tsconfig.json`, shared libraries), then the consumers. This order is what lets the reference check pass.
- **Circular dependency** (A imports B and B imports A): put them in the same batch.
- **Large binaries** (images, audio): dedicated batches, with no check other than integrity.
- **`.claude/`, `.codex/`, `.vibe/`, `.agents/` files**: a separate batch. If an agent or a skill in
  `.claude/` changed, run `pnpm run sync-agents` before checking; `.codex/`, `.vibe/` and `.agents/` are
  generated, never edit them by hand.
- **Never committed**: `src/legacy/` and `resources/` (git-ignored on purpose), `.claude/settings.local.json`, `.env*`, `node_modules/`, `dist/`.

## Review

Before `git add`, go through `git diff --stat` (or the file list) and check there is no temporary file,
no backup (`.bak`, `~`), no log and no build output.

## Message

`<type>(<scope>): <imperative summary, < 72 characters>`, in English like the repository history.
Types: `feat`, `fix`, `refactor`, `docs`, `chore`, `build`, `test`, `style`, `ci`. Optional body listing
the notable files. End with the attribution lines required by the environment.

## Batch failure

1. Commit nothing, stage nothing (`git restore --staged .` if the index was touched).
2. Report per file: name, failed check, exact error message, suggested fix.
3. Stop, or continue only with the batches **unrelated** to the failed batch (no import or reference to
   it). When hesitating, stop.
4. After the user's fix, rerun the batch from step 3.1.

## Common mistakes

| Mistake | Consequence |
| --- | --- |
| `git add .` or `git commit -a` | brings in unchecked files outside the batch |
| Committing the passing file and leaving the failing one | the clone references a missing file |
| Ignoring a `SKIP` without understanding why | a check did not run: say so in the report |
| Fixing the code in the same pass without rerunning the script | the commit holds unchecked code |
| Batch depending on an earlier failed batch | the batch is valid alone but breaks the clone |