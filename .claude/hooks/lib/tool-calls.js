// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

/**
 * Reads the tool calls of Claude Code, Codex and Mistral Vibe in one way, so the hooks of
 * .claude/hooks, .codex/hooks and .vibe/hooks share the same checks:
 *
 *   Claude Code  Edit / Write / NotebookEdit {file_path | notebook_path}, Bash / PowerShell {command}
 *   Codex        apply_patch {command: "*** Begin Patch ..."} (also matched as Edit / Write), Bash {command}
 *   Vibe         write_file / edit {file_path}, bash / process_start {command}; the payload holds
 *                qualified names (`file_system.bash`, `process.start`)
 */

import path from 'node:path';

const SHELL_TOOLS = new Set(['bash', 'git_bash', 'powershell', 'shell', 'exec_command', 'process_start']);
/** Tools that write the file named in their input (reading tools such as read_file are not listed). */
const EDIT_TOOLS = new Set([
    'edit', 'multiedit', 'write', 'notebookedit', 'apply_patch',
    'write_file', 'search_replace', 'str_replace', 'create_file', 'edit_file',
]);
/** Tools that read or search the path named in their input. */
const READ_TOOLS = new Set(['read', 'read_file', 'grep']);
// `*** Add File: x`, `*** Update File: x`, `*** Delete File: x`, `*** Move to: x` (Codex patch format).
const PATCH_FILE_LINE = /^\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+)$/;

/**
 * Tool name without its namespace, lower-cased: `file_system.bash` → `bash`. Vibe's `process.start` keeps its
 * prefix (`process_start`): `start` alone would be ambiguous.
 * @param {unknown} name
 */
export function shortToolName(name) {
    if (typeof name !== 'string') return '';
    if (name.toLowerCase() === 'process.start') return 'process_start';
    return name.split('.').pop()?.toLowerCase() ?? '';
}

/**
 * Files named by a Codex patch.
 * @param {unknown} patch
 * @returns {string[]}
 */
export function patchPaths(patch) {
    if (typeof patch !== 'string') return [];
    return patch.split(/\r?\n/).flatMap((line) => {
        const file = PATCH_FILE_LINE.exec(line.trim())?.[1]?.trim();
        return file ? [file] : [];
    });
}

/**
 * The shell command a call runs, or null when it is not a shell tool.
 * @param {{ tool_name?: unknown, tool_input?: Record<string, any> }} call
 */
export function shellCommand(call) {
    if (!SHELL_TOOLS.has(shortToolName(call.tool_name))) return null;
    const command = call.tool_input?.command ?? call.tool_input?.cmd;
    if (Array.isArray(command)) return command.join(' ');
    return typeof command === 'string' ? command : null;
}

/**
 * Absolute paths of the files a file-editing call writes (not the shell: see shellCommand).
 * @param {{ tool_name?: unknown, tool_input?: Record<string, any> }} call
 * @param {string} cwd directory the call runs from
 * @returns {string[]}
 */
export function editedFiles(call, cwd) {
    const input = call.tool_input ?? {};
    const name = shortToolName(call.tool_name);
    if (!EDIT_TOOLS.has(name)) return [];

    const direct = input.file_path ?? input.notebook_path ?? input.path ?? input.filepath;
    const files = typeof direct === 'string' && direct ? [direct] : [];
    // Codex sends its patch in `command` (apply_patch, even when matched as Edit/Write).
    files.push(...patchPaths(input.command), ...patchPaths(input.patch), ...patchPaths(input.input));
    return [...new Set(files)].map((file) => path.resolve(cwd, file));
}

/**
 * Absolute paths a reading call opens (not the shell: see shellCommand).
 * @param {{ tool_name?: unknown, tool_input?: Record<string, any> }} call
 * @param {string} cwd directory the call runs from
 * @returns {string[]}
 */
export function readFiles(call, cwd) {
    if (!READ_TOOLS.has(shortToolName(call.tool_name))) return [];
    const file = call.tool_input?.file_path ?? call.tool_input?.path;
    return typeof file === 'string' && file ? [path.resolve(cwd, file)] : [];
}
