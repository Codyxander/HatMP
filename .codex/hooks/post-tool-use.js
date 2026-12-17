/**
 * Codex PostToolUse hook — auto lint
 *
 * Wired in ../hooks.json for the `apply_patch` tool (also matched as Edit / Write). Lints the files the patch
 * wrote and reports the errors back as feedback (exit code 2, replaces the tool result). The checks are the
 * ones of .claude/hooks, shared through ../../.claude/hooks/lib.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintCall } from '../../.claude/hooks/lib/hook-checks.js';
import { runHook } from '../../.claude/hooks/lib/hook-protocol.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

runHook('codex', (payload) => {
  const errors = lintCall(ROOT, payload, payload.cwd || process.cwd());
  return errors ? { context: errors } : null;
});
