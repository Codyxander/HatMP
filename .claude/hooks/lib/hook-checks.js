/**
 * The checks of the .claude/hooks scripts, for any tool whose calls ./tool-calls.js can read
 * (used by the Codex and Mistral Vibe adapters of .codex/hooks and .vibe/hooks).
 */

import path from 'node:path';
import { lintFile } from './lint-file.js';
import { envFileInCommand, protectedPath, protectedPathInCommand } from './protected-paths.js';
import { isGitCommit, runReuseLint } from './reuse-lint.js';
import { editedFiles, shellCommand } from './tool-calls.js';

/** @typedef {{ tool_name?: unknown, tool_input?: Record<string, any> }} ToolCall */

/**
 * pre-edit-guard: why the call must be refused (it writes a protected path), or null.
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
    return envFile ? `BLOCKED: ${envFile} holds secrets and must not be read by shell commands` : null;
}

/**
 * pre-commit-reuse: `{ block }` when a `git commit` must wait for REUSE compliance, `{ warn }` when the
 * check could not run, null otherwise.
 * @param {string} root
 * @param {ToolCall} call
 * @returns {{ block: string } | { warn: string } | null}
 */
export function reuseCall(root, call) {
    if (!isGitCommit(shellCommand(call))) return null;
    const result = runReuseLint(root);
    if (result.status === 'failed') return { block: result.message };
    if (result.status === 'skipped') return { warn: result.message };
    return null;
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
