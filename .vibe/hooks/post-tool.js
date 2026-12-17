/**
 * Vibe post_tool hook — auto lint
 *
 * Wired in ../hooks.toml for the file-writing tools. Lints the files the call wrote and appends the errors to
 * the tool result (`hook_specific_output.additional_context`). The checks are the ones of .claude/hooks,
 * shared through ../../.claude/hooks/lib.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintCall } from '../../.claude/hooks/lib/hook-checks.js';
import { runHook } from '../../.claude/hooks/lib/hook-protocol.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

runHook('vibe', (payload) => {
  if (payload.tool_status === 'failure') return null;
  const errors = lintCall(ROOT, payload, payload.cwd || process.cwd());
  return errors ? { context: errors } : null;
});
