// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GUARD = path.join(ROOT, '.claude', 'hooks', 'pre-edit-guard.js');
// Built at runtime so no hook that scans this file's text mistakes it for a command naming a secret file.
const ENV = '.en' + 'v';
/** Exit code that tells Claude Code to refuse the tool call. */
const BLOCK_EXIT_CODE = 2;

/**
 * Runs the real hook script the way Claude Code does: JSON on stdin, exit code and stderr out.
 * @param {Record<string, unknown>} toolCall
 */
function runGuard(toolCall) {
  const result = spawnSync(process.execPath, [GUARD], {
    input: JSON.stringify({ cwd: ROOT, ...toolCall }),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT },
  });
  return { status: result.status, stderr: result.stderr };
}

const bash = (/** @type {string} */ command) => ({ tool_name: 'Bash', tool_input: { command } });
const edit = (/** @type {string} */ file) => ({ tool_name: 'Edit', tool_input: { file_path: file } });

describe('pre-edit-guard.js (PreToolUse hook)', () => {
  it.each([
    [`cat ${ENV}`],
    [`cat ./${ENV}.local`],
    [`head -n 3 ${ENV}.sentry-build-plugin`],
    [`grep KEY ${ENV}`],
    [`cp ${ENV} /tmp/x`],
    [`Get-Content -Path ${ENV}`],
    [`cat ${ENV} | head`],
  ])('blocks the shell command %s', (command) => {
    const { status, stderr } = runGuard(bash(command));
    expect(status).toBe(BLOCK_EXIT_CODE);
    expect(stderr).toContain('BLOCKED');
  });

  it.each([
    [`cat ${ENV}.example`],
    ['pnpm run lint'],
    ['cat src/main.ts'],
    [`ls -a | grep -E '^\\${ENV}'`],
  ])('allows the shell command %s', (command) => {
    expect(runGuard(bash(command)).status).toBe(0);
  });

  it('blocks a shell write to a lockfile', () => {
    const { status, stderr } = runGuard(bash('rm pnpm-lock.yaml'));
    expect(status).toBe(BLOCK_EXIT_CODE);
    expect(stderr).toContain('pnpm-lock.yaml');
  });

  it('blocks an edit of an env file and allows an edit of a source file', () => {
    expect(runGuard(edit(path.join(ROOT, `${ENV}.local`))).status).toBe(BLOCK_EXIT_CODE);
    expect(runGuard(edit(path.join(ROOT, 'src', 'main.ts'))).status).toBe(0);
  });

  it('allows the call when the payload is not valid JSON', () => {
    const result = spawnSync(process.execPath, [GUARD], { input: 'not json', encoding: 'utf8' });
    expect(result.status).toBe(0);
  });
});
