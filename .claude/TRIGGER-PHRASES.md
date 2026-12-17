# Trigger phrases

Skills (`.claude/skills/*/SKILL.md`) and agents (`.claude/agents/*.md`) have a `description` field in their
frontmatter. Claude reads that description to decide when to load a skill or delegate to an agent. Many
descriptions end with **trigger phrases**: quoted examples of what a user typically writes, such as
`Triggers on "commit par lots", "vérifier avant de commiter"`.

## Write trigger phrases in your own language

Everything in this folder is written in English, **except the trigger phrases**, which are written in the
language the user actually types in. This repository's author writes in French, so many trigger phrases
are in French.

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

## Files that currently hold French trigger phrases

| File | Phrases |
| --- | --- |
| `agents/batch-committer.md` | "commit par lots", "commiter par petits paquets", "analyse puis commit" |
| `agents/deps-auditor.md` | "audit des dépendances", "dépendances obsolètes", "vulnérabilités npm" |
| `agents/pm-migrator.md` | "migre vers pnpm", "passe ce projet à bun", "remplacer yarn par npm" |
| `agents/project-scanner.md` | "scanne les projets", "quel gestionnaire utilise ce projet", "inventaire des projets" |
| `agents/security-auditor.md` | "audit complet", "vérification de sécurité avant release" |
| `agents/task-runner.md` | "lance les tests sur tous les projets", "build de tout le monorepo" |
| `agents/tauri-v2-reviewer.md` | "revoir le code tauri" |
| `skills/commit-batches/SKILL.md` | "commit par lots", "commiter par petits paquets", "vérifier avant de commiter", "le dépôt ne doit pas casser au clone" |
| `skills/pm-detect/SKILL.md` | "quel gestionnaire de paquets", "npm ou yarn ou pnpm" |
| `skills/pm-migrate/SKILL.md` | "migrer vers pnpm", "passer à bun" |
| `skills/security-reviewer/SKILL.md` | "audit de sécurité", "scan sécurité" |
| `skills/semgrep-scan/SKILL.md` | "vérifier la sécurité", "analyser la sécurité" |
| `skills/sonarqube-cloud-scan/SKILL.md` | "qualité du code", "analyser avec sonar", "lancer sonar" |
| `skills/tauri-security/SKILL.md` | "sécurité tauri", "configurer les permissions" |
| `skills/tauri-v2-capability/SKILL.md` | "configurer les permissions", "ouvrir un fichier depuis le front" |
| `skills/vite-tauri-config/SKILL.md` | "Vite ne marche pas avec Tauri", "configurer vite" |

The "Invocation examples" table of `agents/batch-committer.md` also uses French example prompts.
