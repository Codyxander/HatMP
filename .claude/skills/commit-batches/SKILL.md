---
name: commit-batches
description: Use when many files are waiting to be committed (untracked or modified) and they must be committed in small verified batches, so that every commit on the repository stays cloneable and buildable. Triggers on "commit par lots", "commiter par petits paquets", "vérifier avant de commiter", "le dépôt ne doit pas casser au clone".
---

# Commit in verified batches

> Package-manager commands below are written as `<pm-…>` tokens (`<pm-run> <script>`, `<pm-exec> <bin>`…): resolve them
> with the table in `CLAUDE.md` (§ Package manager) before running them.

Split the pending files into small batches, check each batch, and commit a batch only if **all** its
files pass **all** the checks. A failed batch is never committed, not even partially: a broken commit
would make the repository unusable after a `git clone`.

## Non-negotiable rules

- A batch is committed whole or not at all. Never a commit "without the failing file".
- No workaround: no `--no-verify`, no disabled lint rule, no `// eslint-disable` added to make a batch
  pass, unless the user explicitly asks.
- A check tool that cannot be found (`node_modules` missing) is a **failure**, not a success.
  In that case: `<pm-run> setup`, then rerun.
- A failed batch blocks the following batches that depend on it. When in doubt, stop at the first failure.
- No `git push`. The skill commits locally only.
- Code fixes are not part of this skill: the failure is reported, the user (or the main agent) fixes it,
  then the batch is rerun.

## Procedure

1. **Inventory**: `git status --porcelain -uall`. Ignored files (`.gitignore`) do not show up;
   never force them with `git add -f`.
2. **Split into batches** (see "Building the batches"): 5 to 15 files per batch.
3. **For each batch, in order**:
   1. Run `node .claude/skills/commit-batches/scripts/check-batch.mjs [--tests] <batch files>`.
   2. Exit 0 → continue. Exit 1 → **do not commit**, note the errors, go to "Batch failure".
   3. Quick review by the agent (see "Review"): no stray file in the batch.
   4. Stage **only** the batch files: `git add -- <batch files>`. Check with
      `git diff --cached --name-only` that the index holds exactly the batch (otherwise `git restore --staged`
      on the extra files, which deletes nothing from disk).
   5. Commit with a Conventional Commits message (see "Message"). The `pre-commit-reuse` hook
      runs `reuse lint`: if it refuses, the commit did not happen; treat it as a batch failure.
   6. Check: `git status --porcelain -- <batch files>` must be empty.
4. **Final report**: table batch → files → result (committed, failed, not processed) with the errors.

## Use from a terminal (without an agent)

`check-batch.mjs --staged` (or no argument) checks the git index, and `pre-commit-reuse.js --cli` runs the
REUSE check: `<pm-run> check:staged` and `<pm-run> check:reuse`. The git hook `.githooks/pre-commit`
(`core.hooksPath`) chains both (without typecheck) on every `git commit`; `git commit --no-verify`
bypasses it. It is skipped under Claude Code (`CLAUDECODE` variable), where the tool hook already runs the check.

## What `check-batch.mjs` checks

| Check | Detail |
| --- | --- |
| Integrity | files present, < 90 MB, no `.env` / private key / token |
| `eslint` | `.js .mjs .cjs .ts .mts .cts` (legacy included, through `eslint.config.js`) |
| `stylelint` | `.css .scss` |
| `htmlhint` | `.html` |
| `markdownlint` | `.md` |
| JSON | `.json` parsable |
| Local references | relative `import`, `src=`, `href=`, `@use`: the target must be **in the batch or already in `HEAD`** |
| Typecheck | `tsc --noEmit`; only errors located in the batch files block (`--no-typecheck` to skip it) |
| Related tests | `vitest related --run` (only with `--tests`) |

Files inside a `templates/` folder (templates with `__PLACEHOLDERS__`) only go through the integrity
check: no lint, no JSON validity, no local references.

The local-reference check is the one that protects against a broken clone: a file that imports a module
not committed yet passes lint on its own, but crashes after `git clone`. Aliases (`@ts`, `@scss/`,
`@locales/`) and registry packages are not resolved by the script: check them by hand (`vite.config.ts`,
`tsconfig.json`) when the batch uses them.

## Building the batches

- **Consistency first**: one batch = one functional unit (an HTML page and its scripts/styles, a
  `roomNNN.js` room and its neighbours, a config file and what it drives).
- **Dependencies first**: commit first the files the others depend on (root config, `package.json`,
  `tsconfig.json`, shared libraries), then the consumers. This order is what lets the reference check pass.
- **Circular dependency** (A imports B and B imports A): put them in the same batch.
- **Large binaries** (images, audio): dedicated batches, with no check other than integrity.
- **`.claude/`, `.codex/`, `.vibe/`, `.agents/` files**: a separate batch. If an agent or a skill in
  `.claude/` changed, run `<pm-run> sync-agents` before checking; `.codex/`, `.vibe/` and `.agents/` are
  generated, never edit them by hand.
- **Never committed**: `.claude/settings.local.json`, `.env*`, `node_modules/`, `dist/`.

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
