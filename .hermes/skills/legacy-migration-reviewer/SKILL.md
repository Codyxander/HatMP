---
name: legacy-migration-reviewer
description: "Use when reviewing a legacy-to-ESM migration. Subagent."
license: Apache-2.0
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Legacy Migration Reviewer (subagent)

**When to use**: Use proactively after a HatMP script was migrated from src/legacy to an ES module with the legacy-to-esm skill, before committing, to compare the module with the original and report every difference in behaviour. Read-only. Delegate on "vérifier la migration", "comparer avec l'original", "relire le module migré".

Hermes has no agent files: this skill starts the agent with `delegate_task`. Its full instructions are in
`references/role.md`. Do not load them here, the subagent reads them itself.

## Start it

Call `delegate_task` with one task:

- `goal`: "Act as the legacy-migration-reviewer agent on <scope>", with the scope the user gave (files, folder, target or `all`).
- `context`, filled in because the subagent knows nothing of this conversation:
  - Project root: `<absolute path of the repository>`. Run every command from there.
  - First read `<project root>/.hermes/skills/legacy-migration-reviewer/references/role.md` completely with `read_file`, then follow it.
  - Read-only: never edit, create or delete a project file, never commit. Builds and tests the role asks for are allowed.
  - The facts it needs: what changed, earlier reports, known constraints.
  - The language of the report: the one the user writes in.

Several independent agents can run in parallel: one entry per agent in `tasks`.

## When it returns

Give the user the findings. Fix them only if the user asked for fixes, with the skills the report names.
