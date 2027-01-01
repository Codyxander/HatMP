// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

/**
 * The checks of the .claude/hooks scripts, for any tool whose calls ./tool-calls.js can read
 * (used by the adapters of .codex/hooks and .vibe/hooks, and by .claude/hooks/pre-commit-reuse.js).
 */

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { deniedBy, unwrapShell } from './deny-rules.js';
import { lintFile } from './lint-file.js';
import { envFileInCommand, protectedPath, protectedPathInCommand } from './protected-paths.js';
import { editedFiles, readFiles, shellCommand } from './tool-calls.js';

/** @typedef {{ tool_name?: unknown, tool_input?: Record<string, any> }} ToolCall */

/**
 * pre-edit-guard: why the call must be refused (it writes a protected path, or breaks a
 * `permissions.deny` rule of .claude/settings.json), or null.
 * @param {string} root
 * @param {ToolCall} call
 * @param {string} cwd
 */
export function guardCall(root, call, cwd) {
    const command = shellCommand(call);
    const blocked =
        command === null
            ? editedFiles(call, cwd).map((file) => protectedPath(file, root)).find(Boolean)
            : protectedPathInCommand(command, cwd, root);
    if (blocked) return `BLOCKED: ${blocked} should not be modified directly`;

    // Secrets: a shell command must not touch a `.env` file at all, not even to read it.
    const envFile = command === null ? null : envFileInCommand(command, cwd, root);
    if (envFile) return `BLOCKED: ${envFile} holds secrets and must not be read by shell commands`;

    const files = [...editedFiles(call, cwd), ...readFiles(call, cwd)];
    const rule = deniedBy(root, command, files, cwd);
    return rule ? `BLOCKED: denied by the rule ${rule} of .claude/settings.json` : null;
}

/** Options of `git` itself (before the subcommand) whose value is the next word. */
const GIT_OPTIONS_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env']);
const COMMAND_WORDS = /"[^"]*"|'[^']*'|\S+/g;

/**
 * True when one segment of a shell command runs `git commit`, also as `git -C dir commit`,
 * `VAR=x git commit` or `bash -lc "git commit"`.
 * @param {string} segment
 */
function isGitCommit(segment) {
    const words = unwrapShell(segment).match(COMMAND_WORDS) ?? [];
    let at = words.findIndex((word) => !/^\w+=/.test(word));
    const program = words[at]?.split(/[\\/]/).pop()?.toLowerCase();
    if (program !== 'git' && program !== 'git.exe') return false;
    at++;
    while (words[at]?.startsWith('-')) at += GIT_OPTIONS_WITH_VALUE.has(words[at] ?? '') ? 2 : 1;
    return /^commit["']?$/.test(words[at] ?? '');
}

/**
 * Pre-commit REUSE check: every file of the working tree needs its copyright and licence, in an SPDX
 * header or in REUSE.toml. Skipped in a project without REUSE metadata.
 * @param {string} root
 * @param {ToolCall} call
 * @returns {{ block: string } | null}
 */
export function reuseCall(root, call) {
    const command = shellCommand(call);
    if (!command) return null;

    if (!unwrapShell(command).split(/&&|\|\||[;|&\n]/).some(isGitCommit)) return null;

    const reuseMetadata = ['REUSE.toml', '.reuse/dep5', 'LICENSES']
        .some((entry) => existsSync(path.join(root, entry)));
    if (!reuseMetadata) return null;

    const result = spawnSync(process.platform === 'win32' ? 'uvx.exe' : 'uvx', [
        '--from', 'reuse[charset-normalizer]', 'reuse', 'lint',
    ], { cwd: root, encoding: 'utf8', timeout: 120_000 });
    if (result.status === 0) return null;

    const details = [result.stdout, result.stderr].filter(Boolean).join('\n').trim()
        || result.error?.message
        || `reuse lint exited with status ${String(result.status)}`;
    return { block: `BLOCKED: REUSE lint failed before commit.\n${details}` };
}

/**
 * post-lint: lint errors of the files the call wrote, or null.
 * @param {string} root
 * @param {ToolCall} call
 * @param {string} cwd
 */
export function lintCall(root, call, cwd) {
    const errors = editedFiles(call, cwd)
        .map((file) => {
            const output = lintFile(file, root);
            return output ? `${path.relative(root, file).replaceAll('\\', '/')}:\n${output}` : null;
        })
        .filter(Boolean);
    return errors.length ? errors.join('\n\n') : null;
}
