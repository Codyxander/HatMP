// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

/**
 * Lints one edited file with the linter matching its extension. Shared by the
 * post-edit hooks (other agents' hooks, such as .codex/hooks or .vibe/hooks,
 * can import this file too).
 *
 * The extension → linter map (eslint, stylelint, htmlhint) and the excluded paths are
 * defined below, in LINTERS and EXCLUDED_FROM_LINT.
 *
 * Linters are resolved from the project root (not the current working
 * directory, which the agent may have moved into a sub-folder) and run from it
 * so the root configs (eslint.config.js, stylelint.config.mjs, .htmlhintrc...) apply.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { matchAny } from './glob.js';

/** Linter binaries (relative to the project root) and the arguments to lint one file. */
const LINTER_COMMANDS = {
  eslint: { bin: 'node_modules/eslint/bin/eslint.js', args: (/** @type {string} */ file) => [file] },
  stylelint: { bin: 'node_modules/stylelint/bin/stylelint.mjs', args: (/** @type {string} */ file) => [file] },
  htmlhint: { bin: 'node_modules/htmlhint/bin/htmlhint', args: (/** @type {string} */ file) => [file] },
};

/** File extension → linter, as in the `lint:*` scripts of package.json. */
const LINTERS = {
  '.js': 'eslint',
  '.mjs': 'eslint',
  '.cjs': 'eslint',
  '.ts': 'eslint',
  '.mts': 'eslint',
  '.cts': 'eslint',
  '.css': 'stylelint',
  '.scss': 'stylelint',
  '.html': 'htmlhint',
};

/** Project paths passed to a linter: letters, digits and common file-name symbols, never a leading "-". */
const SAFE_RELATIVE_PATH = /^[\p{L}\p{N}_.@~][\p{L}\p{N}_.@~/ +(),[\]-]*$/u;

/** Paths never linted by the hook: build output and the legacy engine (`src/legacy/`, which the ESLint config ignores too). */
const EXCLUDED_FROM_LINT = ['dist/**', 'src-tauri/target/**', 'src/legacy/**'];

/**
 * Lint errors of `filePath` (absolute), or null when it is clean or not lintable.
 * @param {string} filePath
 * @param {string} projectRoot
 * @returns {string | null}
 */
export function lintFile(filePath, projectRoot) {
  if (!existsSync(filePath)) return null;

  // Only lint files that belong to the project, never dependencies, build output
  // or the paths the project excludes from linting.
  const relative = path.relative(projectRoot, filePath).replaceAll('\\', '/');
  if (
    relative.startsWith('../') ||
    path.isAbsolute(relative) ||
    relative.split('/').includes('node_modules')
  ) {
    return null;
  }

  if (matchAny(EXCLUDED_FROM_LINT, relative)) return null;

  const linterName = /** @type {Record<string, string>} */ (LINTERS)[path.extname(filePath).toLowerCase()];
  const linter = linterName
    ? LINTER_COMMANDS[/** @type {keyof typeof LINTER_COMMANDS} */ (linterName)]
    : undefined;
  if (!linter) return null;

  // A missing linter (not a dependency, or dependencies not installed) must not block edits.
  const linterPath = path.join(projectRoot, linter.bin);
  if (!existsSync(linterPath)) return null;

  // The path comes from the agent: only lint plain project paths. One that starts with "-" (such as
  // "--fix.js") or holds control characters is skipped, and the "./" prefix below is a second guard.
  if (!SAFE_RELATIVE_PATH.test(relative)) return null;

  const result = spawnSync(process.execPath, [linterPath, ...linter.args(`./${relative}`)], {
    cwd: projectRoot,
    encoding: 'utf8',
  });
  if (result.status === 0) return null;

  const output = (result.stdout || '') + (result.stderr || '');
  return output.trim() || result.error?.message || 'Lint error';
}
