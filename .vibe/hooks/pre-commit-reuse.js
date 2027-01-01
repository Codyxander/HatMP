// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

/**
 * Mistral Vibe pre_tool hook — REUSE check before `git commit`
 *
 * Refuses the commit when `reuse lint` fails (see reuseCall in .claude/hooks/lib/hook-checks.js).
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reuseCall } from '../../.claude/hooks/lib/hook-checks.js';
import { runHook } from '../../.claude/hooks/lib/hook-protocol.js';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

runHook('vibe', (payload) => reuseCall(PROJECT_ROOT, payload));
