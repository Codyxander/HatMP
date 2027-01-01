// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

/**
 * Claude Code PreToolUse hook — REUSE check before `git commit`
 *
 * Refuses the commit when `reuse lint` fails (see reuseCall in .claude/hooks/lib/hook-checks.js).
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reuseCall } from './lib/hook-checks.js';
import { runHook } from './lib/hook-protocol.js';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

runHook('claude', (payload) => reuseCall(PROJECT_ROOT, payload));
