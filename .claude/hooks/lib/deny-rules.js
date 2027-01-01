// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

/**
 * Applies the `permissions.deny` rules of .claude/settings.json to the other tools (Codex, Mistral Vibe),
 * which do not read that file. Claude Code enforces them itself.
 *
 *   Bash(glob) / PowerShell(glob)  matched against each segment of a shell command, whatever the shell:
 *                                  Codex names its shell tool `Bash` even when it runs PowerShell
 *   Read(path)                     matched against the files a tool opens and the paths a command names;
 *                                  `./x` starts at the project root, `~/x` at the home folder
 *
 * Best effort, like protected-paths.js: variables, command substitution and scripts are not followed.
 * Rules for other tools are ignored.
 */

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { matchGlob } from './glob.js';

const RULE = /^(\w+)\((.+)\)$/;
const SHELL_RULE_TOOLS = new Set(['Bash', 'PowerShell']);
const SEGMENT_SEPARATORS = /&&|\|\||[;|&\n]/;
const WORD_SEPARATORS = /[\s;&|<>()"'`=,]+/;
const SHELLS = new Set(['bash', 'sh', 'zsh', 'pwsh', 'powershell']);
const SHELL_COMMAND_FLAGS = new Set(['-c', '-lc', '-command']);
const HOME_PREFIX = /^(?:~|\$HOME|\$\{HOME\}|\$env:USERPROFILE|%USERPROFILE%)(?=[\\/]|$)/i;

/**
 * Rules of `permissions.deny`, as [tool, pattern, rule text].
 * @param {string} root
 * @returns {[string, string, string][]}
 */
function readDenyRules(root) {
    const settings = JSON.parse(readFileSync(path.join(root, '.claude/settings.json'), 'utf8'));
    /** @type {string[]} */
    const rules = settings.permissions?.deny ?? [];
    return rules.flatMap((rule) => {
        const [, tool, pattern] = RULE.exec(rule) ?? [];
        return tool && pattern ? [/** @type {[string, string, string]} */ ([tool, pattern, rule])] : [];
    });
}

/**
 * The command that matters in `bash -lc "..."` or `pwsh -NoProfile -Command "..."`: the quoted one.
 * Any other command is returned as is.
 * @param {string} command
 */
export function unwrapShell(command) {
    const words = command.trim().split(' ');
    const shell = words[0]?.split(/[\\/]/).pop()?.toLowerCase().replace(/\.exe$/, '') ?? '';
    if (!SHELLS.has(shell)) return command;
    const flagAt = words.findIndex((word) => SHELL_COMMAND_FLAGS.has(word.toLowerCase()));
    return flagAt === -1 ? command : words.slice(flagAt + 1).join(' ').trim().replace(/^["']/, '');
}

/**
 * Glob match of a whole command, where `*` also crosses `/` (glob.js stops there, so `/` is masked).
 * @param {string} pattern
 * @param {string} command
 */
function matchCommand(pattern, command) {
    const mask = (/** @type {string} */ text) => text.replaceAll('/', '\0').toLowerCase();
    return matchGlob(mask(pattern), mask(command));
}

/** @param {string} file @param {string} cwd */
function absolutePath(file, cwd) {
    return path.resolve(cwd, file.replace(HOME_PREFIX, () => homedir()));
}

/**
 * True when `absolute` is covered by a Read rule. A folder whose whole content is denied (`~/.ssh/**`) is
 * covered too: searching it reads its files.
 * @param {string} pattern
 * @param {string} absolute
 * @param {string} root
 */
function matchPath(pattern, absolute, root) {
    const inHome = pattern.startsWith('~/');
    const relative = path.relative(inHome ? homedir() : root, absolute).replaceAll('\\', '/');
    if (relative.startsWith('../') || path.isAbsolute(relative)) return false;

    // Windows and macOS file names ignore case.
    const fold = (/** @type {string} */ text) => (process.platform === 'linux' ? text : text.toLowerCase());
    const glob = fold(inHome ? pattern.slice(2) : pattern);
    return matchGlob(glob, fold(relative)) || (glob.endsWith('/**') && matchGlob(glob.slice(0, -3), fold(relative)));
}

/**
 * The deny rule a call breaks, or null.
 * @param {string} root
 * @param {string | null} command shell command, or null when the call is not a shell one
 * @param {string[]} files files a non-shell call opens
 * @param {string} cwd directory the call runs from
 * @returns {string | null}
 */
export function deniedBy(root, command, files, cwd) {
    const unwrapped = unwrapShell(command ?? '');
    const segments = unwrapped
        .split(SEGMENT_SEPARATORS)
        .map((segment) => segment.trim().replace(/\s+/g, ' ').replace(/["']+$/, ''));
    const words = unwrapped.split(WORD_SEPARATORS).filter((word) => word && !word.startsWith('-'));
    const paths = [...files, ...words].map((file) => absolutePath(file, cwd));

    for (const [tool, pattern, rule] of readDenyRules(root)) {
        const denied = SHELL_RULE_TOOLS.has(tool)
            ? segments.some((segment) => matchCommand(pattern, segment))
            : tool === 'Read' && paths.some((file) => matchPath(pattern, file, root));
        if (denied) return rule;
    }
    return null;
}
