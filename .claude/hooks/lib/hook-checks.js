/**
 * The checks of the .claude/hooks scripts, for any tool whose calls ./tool-calls.js can read
 * (used by the Codex and Mistral Vibe adapters of .codex/hooks and .vibe/hooks).
 */

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { lintFile } from './lint-file.js';
import { envFileInCommand, protectedPath, protectedPathInCommand } from './protected-paths.js';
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
 * Pre-commit REUSE check, when this project opts into the REUSE specification.
 * Projects without REUSE metadata (including this one) skip the check.
 * @param {string} root
 * @param {ToolCall} call
 * @returns {{ block: string } | null}
 */
export function reuseCall(root, call) {
    const command = shellCommand(call);
    if (!command) return null;

    const isCommit = command
        .split(/&&|\|\||[;|\n]/)
        .some((segment) => /^\s*git(?:\.exe)?\s+commit(?:\s|$)/i.test(segment));
    if (!isCommit) return null;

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
