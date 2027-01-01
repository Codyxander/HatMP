---
name: build-validator
description: "Use when checking release readiness. Subagent report."
license: Apache-2.0
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Build Validator (subagent)

**When to use**: Pre-release build validator. Runs a full pre-release checklist — dependencies, lint, types, tests, licensing, bundle size gate, version consistency, and platform prerequisites — before a web build or, for Tauri projects, a Windows (.exe), Linux (.deb, .rpm, .AppImage) or Android (.apk) build.

Hermes has no agent files: this skill starts the agent with `delegate_task`. Its full instructions are in
`references/role.md`. Do not load them here, the subagent reads them itself.

## Start it

Call `delegate_task` with one task:

- `goal`: "Act as the build-validator agent on <scope>", with the scope the user gave (files, folder, target or `all`).
- `context`, filled in because the subagent knows nothing of this conversation:
  - Project root: `<absolute path of the repository>`. Run every command from there.
  - First read `<project root>/.hermes/skills/build-validator/references/role.md` completely with `read_file`, then follow it.
  - Read-only: never edit, create or delete a project file, never commit. Builds and tests the role asks for are allowed.
  - The facts it needs: what changed, earlier reports, known constraints.
  - The language of the report: the one the user writes in.

Several independent agents can run in parallel: one entry per agent in `tasks`.

## When it returns

Give the user the findings. Fix them only if the user asked for fixes, with the skills the report names.
