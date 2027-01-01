// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

/**
 * Mistral Vibe pre_tool hook — File protection
 *
 * Counterpart of .claude/hooks/pre-edit-guard.js. The rules live in .claude/hooks/lib: change them there.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardCall } from '../../.claude/hooks/lib/hook-checks.js';
import { runHook } from '../../.claude/hooks/lib/hook-protocol.js';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

runHook('vibe', (payload) => {
  const reason = guardCall(PROJECT_ROOT, payload, payload.cwd || process.cwd());
  return reason ? { block: reason } : null;
});
