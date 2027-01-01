---
name: security-reviewer
description: "Use when reviewing security by hand. Subagent report."
license: Apache-2.0
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Security Review (subagent)

**When to use**: In-depth manual security review for JS/web projects, plus Tauri permissions, CSP and Rust code security when the project uses Tauri. Checks OWASP vulnerabilities. Use proactively before release builds, after adding new Tauri commands, after CSP or capability changes, or whenever the user asks for a "security review", "revue de sécurité", or "vérifier la CSP". To only run the scanners and get one report, use security-auditor.

Hermes has no agent files: this skill starts the agent with `delegate_task`. Its full instructions are in
`references/role.md`. Do not load them here, the subagent reads them itself.

## Start it

Call `delegate_task` with one task:

- `goal`: "Act as the security-reviewer agent on <scope>", with the scope the user gave (files, folder, target or `all`).
- `context`, filled in because the subagent knows nothing of this conversation:
  - Project root: `<absolute path of the repository>`. Run every command from there.
  - First read `<project root>/.hermes/skills/security-reviewer/references/role.md` completely with `read_file`, then follow it.
  - Read-only: never edit, create or delete a project file, never commit. Builds and tests the role asks for are allowed.
  - The facts it needs: what changed, earlier reports, known constraints.
  - The language of the report: the one the user writes in.

Several independent agents can run in parallel: one entry per agent in `tasks`.

## When it returns

Give the user the findings. Fix them only if the user asked for fixes, with the skills the report names.
