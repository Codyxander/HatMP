/**
 * Vibe pre_tool hook — protected paths and REUSE check before a commit
 *
 * Wired in ../hooks.toml for the shell and file-writing tools. Refuses a call that writes a protected path
 * (`{"decision":"deny"}` on stdout) and a `git commit` while `reuse lint` fails. Vibe treats a non-zero exit
 * code as a hook failure, not as a refusal, which is why the answer goes through ../../.claude/hooks/lib/hook-protocol.js.
 * The checks are the ones of .claude/hooks, shared through ../../.claude/hooks/lib.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardCall, reuseCall } from '../../.claude/hooks/lib/hook-checks.js';
import { runHook } from '../../.claude/hooks/lib/hook-protocol.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

runHook('vibe', (payload) => {
  const blocked = guardCall(ROOT, payload, payload.cwd || process.cwd());
  return blocked ? { block: blocked } : reuseCall(ROOT, payload);
});
