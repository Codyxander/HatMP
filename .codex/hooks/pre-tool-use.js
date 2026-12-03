/**
 * Codex PreToolUse hook — protected paths and REUSE check before a commit
 *
 * Wired in ../hooks.json for the `Bash` and `apply_patch` tools. Refuses a call that writes a protected path
 * (exit code 2, reason on stderr) and a `git commit` while `reuse lint` fails. The checks are the ones of
 * .claude/hooks, shared through ../../.claude/hooks/lib.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardCall, reuseCall } from '../../.claude/hooks/lib/hook-checks.js';
import { runHook } from '../../.claude/hooks/lib/hook-protocol.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

runHook('codex', (payload) => {
  const blocked = guardCall(ROOT, payload, payload.cwd || process.cwd());
  return blocked ? { block: blocked } : reuseCall(ROOT, payload);
});
