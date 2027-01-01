<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Trigger phrases

Skills (`.claude/skills/*/SKILL.md`) and agents (`.claude/agents/*.md`) have a `description` field in their
frontmatter. Claude reads that description to decide when to load a skill or delegate to an agent. Many
descriptions end with **trigger phrases**: quoted examples of what a user typically writes, such as
`Triggers on "commit par lots", "vérifier avant de commiter"`.

## Write trigger phrases in your own language

Everything in this folder is written in English, **except the trigger phrases**, which are written in the
language the user actually types in. This repository's author writes in French, so trigger phrases may be
in French.

If you use this configuration in another language, **add trigger phrases in your language** to the
descriptions of the skills and agents you use, so that your Claude recognises your requests and picks the
right skill or agent:

```yaml
description: Use when many files are waiting to be committed ... Triggers on "commit par lots",
  "commit in batches", "commit in kleinen Paketen", "vérifier avant de commiter".
```

Guidelines:

- **Add, don't replace**: keep the existing phrases so the configuration keeps working for other users.
- Write phrases the way you would really type them, including informal wording.
- Keep the rest of the description (what the skill does, when to use it) in English.
- Keep descriptions short: they are loaded in every session, and a very long description makes matching
  less precise.
- Example prompts in a skill body (for instance an "Invocation examples" table) follow the same rule.
