---
name: deps-auditor
description: "Use when auditing dependencies. Subagent, report only."
license: Apache-2.0
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Dependency Auditor (subagent)

**When to use**: Use proactively to audit dependencies of one or several JS/TS projects with whatever package manager they use (npm, pnpm, yarn, bun) - outdated packages, known vulnerabilities, unused or duplicated dependencies, peer-dependency warnings - and return a prioritized update plan. Report-only. Delegate on "audit des dépendances", "dépendances obsolètes", "vulnérabilités npm", "check outdated deps", or before a release.

Hermes has no agent files: this skill starts the agent with `delegate_task`. Its full instructions are in
`references/role.md`. Do not load them here, the subagent reads them itself.

## Start it

Call `delegate_task` with one task:

- `goal`: "Act as the deps-auditor agent on <scope>", with the scope the user gave (files, folder, target or `all`).
- `context`, filled in because the subagent knows nothing of this conversation:
  - Project root: `<absolute path of the repository>`. Run every command from there.
  - First read `<project root>/.hermes/skills/deps-auditor/references/role.md` completely with `read_file`, then follow it.
  - Read-only: never edit, create or delete a project file, never commit. Builds and tests the role asks for are allowed.
  - The facts it needs: what changed, earlier reports, known constraints.
  - The language of the report: the one the user writes in.

Several independent agents can run in parallel: one entry per agent in `tasks`.

## When it returns

Give the user the findings. Fix them only if the user asked for fixes, with the skills the report names.
