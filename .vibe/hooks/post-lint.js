// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

/**
 * Mistral Vibe post_tool hook — Auto lint
 *
 * Counterpart of .claude/hooks/post-lint.js. The linters and exclusions live in .claude/hooks/lib: change
 * them there.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintCall } from '../../.claude/hooks/lib/hook-checks.js';
import { runHook } from '../../.claude/hooks/lib/hook-protocol.js';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

runHook('vibe', (payload) => {
  const errors = lintCall(PROJECT_ROOT, payload, payload.cwd || process.cwd());
  return errors ? { context: errors } : null;
});
