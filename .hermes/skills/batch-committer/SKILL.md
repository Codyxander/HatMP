---
name: batch-committer
description: "Use when delegating verified batch commits to a subagent."
license: Apache-2.0
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Batch Committer (subagent)

**When to use**: Use when many modified or untracked files must be committed in small batches, each batch being analysed first and committed only if every file passes the checks, so the repository stays cloneable. Delegate on "commit par lots", "commiter par petits paquets", "analyse puis commit", or before a first push of an unversioned project.

Hermes has no agent files: this skill starts the agent with `delegate_task`. Its full instructions are in
`references/role.md`. Do not load them here, the subagent reads them itself.

## Start it

Call `delegate_task` with one task:

- `goal`: "Act as the batch-committer agent on <scope>", with the scope the user gave (files, folder, target or `all`).
- `context`, filled in because the subagent knows nothing of this conversation:
  - Project root: `<absolute path of the repository>`. Run every command from there.
  - First read `<project root>/.hermes/skills/batch-committer/references/role.md` completely with `read_file`, then follow it.
  - May only run the checks, `git add -- <batch files>`, `git restore --staged` and `git commit`. Never edit code, never push.
  - The facts it needs: what changed, earlier reports, known constraints.
  - The language of the report: the one the user writes in.

Several independent agents can run in parallel: one entry per agent in `tasks`.

## When it returns

Confirm the commits with `git log --oneline` and `git status --short`, then give the user the batch table. Use this skill only when the user asked for commits.
