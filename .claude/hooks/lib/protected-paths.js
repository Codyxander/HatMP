// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

/**
 * Protected-path rules shared by the pre-edit hooks (other agents' hooks, such
 * as .codex/hooks or .vibe/hooks, can import this file too), so the rules live
 * in one place and cannot drift between tools.
 *
 * The protected globs are listed in PROTECTED_PATHS below.
 * `.env` files and node_modules are always protected.
 *
 * Paths are matched relative to the project root, so the result does not depend
 * on the current working directory, drive-letter case or path separators.
 */

import path from 'node:path';
import { matchAny } from './glob.js';

/**
 * Project-relative globs that must not be edited by hand: the lockfiles (written by the package
 * manager: pnpm, so `pnpm-lock.json`; the other managers' lockfiles stay protected too) and build output.
 */
const PROTECTED_PATHS = [
  'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb',
  'dist/**', 'src-tauri/target/**', 'src-tauri/gen/**',
];
/**
 * Exceptions to PROTECTED_PATHS, checked first. The Gradle build scripts under src-tauri/gen are
 * tracked and hand-maintained (the signing config, the patched dependency versions...), unlike the
 * rest of that folder, which Tauri regenerates.
 */
const ALLOWED_PATHS = ['src-tauri/gen/**/build.gradle.kts'];
// Plain string matching instead of a regex: any regex form of this check still
// trips security/detect-unsafe-regex.
const ENV_NAME = '.env';
const ENV_PREFIX = '.env.';
const ENV_EXAMPLE_SUFFIX = '.example';

// Shell commands are analysed per segment (split on `;`, `&&`, `||`, `|`, newlines).
// Reading a protected file (`cat package-lock.json`, `node node_modules/x.js 2>&1`) stays
// allowed: only a write verb's arguments or a redirection target can be blocked.
const SEGMENT_SEPARATORS = /&&|\|\||[;|\n]/;
const WORD_SEPARATORS = /[\s;&|<>()"'`=,]+/;
// `>` / `>>` / `2>` followed by a target; `2>&1` has no target and never matches.
const REDIRECT_TARGET = /\d?>>?\s*([^\s;&|<>]+)/g;
const WRITE_VERBS = new Set([
  'tee', 'mv', 'cp', 'rm', 'del', 'erase', 'ren', 'truncate', 'dd', 'ln',
  'touch', 'chmod', 'chown', 'rsync',
  'set-content', 'add-content', 'out-file', 'remove-item', 'move-item',
  'copy-item', 'new-item',
]);
const GIT_WRITE_SUBCOMMANDS = new Set(['checkout', 'restore', 'apply', 'rm', 'mv']);
const IN_PLACE_EDITORS = new Set(['sed', 'perl']);
const IN_PLACE_FLAG = /^-\w*i/;

/**
 * True for `.env` and `.env.<anything>` file names (not `config.env.js`),
 * except `.env.*.example` templates which are meant to be committed.
 * @param {string} fileName
 */
function isProtectedEnvFile(fileName) {
  const isEnv = fileName === ENV_NAME || fileName.startsWith(ENV_PREFIX);
  return isEnv && !fileName.endsWith(ENV_EXAMPLE_SUFFIX);
}

/**
 * Display path of `absolute` when it is protected, otherwise null.
 * node_modules is protected wherever it sits; the other rules only apply
 * inside the project.
 * @param {string} absolute
 * @param {string} projectRoot
 * @returns {string | null}
 */
export function protectedPath(absolute, projectRoot) {
  const relative = path
    .relative(projectRoot, absolute)
    .replaceAll('\\', '/');
  const outsideProject =
    relative.startsWith('../') || path.isAbsolute(relative);

  if (absolute.replaceAll('\\', '/').includes('/node_modules/')) {
    return outsideProject ? absolute.replaceAll('\\', '/') : relative;
  }
  if (outsideProject) return null;

  if (matchAny(ALLOWED_PATHS, relative)) return null;

  const isProtected =
    matchAny(PROTECTED_PATHS, relative) ||
    isProtectedEnvFile(path.basename(absolute));
  return isProtected ? relative : null;
}

/**
 * True when one command segment contains a verb that writes to its arguments.
 * @param {string[]} words the segment split into words
 */
function hasWriteVerb(words) {
  const lower = words.map((word) => word.toLowerCase());
  if (lower.some((word) => WRITE_VERBS.has(word))) return true;
  if (lower.some((word) => IN_PLACE_EDITORS.has(word)) && words.some((word) => IN_PLACE_FLAG.test(word))) {
    return true;
  }
  const gitAt = lower.indexOf('git');
  const subcommand = lower[gitAt + 1];
  return gitAt !== -1 && subcommand !== undefined && GIT_WRITE_SUBCOMMANDS.has(subcommand);
}

/**
 * First protected path among the given tokens, otherwise null.
 * @param {string[]} tokens
 * @param {string} cwd directory the command runs from
 * @param {string} projectRoot
 * @returns {string | null}
 */
function firstProtected(tokens, cwd, projectRoot) {
  for (const token of tokens) {
    if (!token || token.startsWith('-')) continue;
    const hit = protectedPath(path.resolve(cwd, token), projectRoot);
    if (hit) return hit;
  }
  return null;
}

/**
 * First protected path a shell command writes to, otherwise null.
 * Best effort on purpose (it cannot understand every shell construct): it
 * catches `> package-lock.json`, `rm dist/a.js`, `sed -i dist/x.js`, `git checkout
 * package-lock.json`... A protected directory named on its own (`rm -rf dist`) is allowed.
 * @param {string} command
 * @param {string} cwd directory the command runs from
 * @param {string} projectRoot
 * @returns {string | null}
 */
export function protectedPathInCommand(command, cwd, projectRoot) {
  if (typeof command !== 'string') return null;

  for (const segment of command.split(SEGMENT_SEPARATORS)) {
    const redirected = [...segment.matchAll(REDIRECT_TARGET)].map((m) => m[1] ?? '');
    const hit =
      firstProtected(redirected, cwd, projectRoot) ||
      (hasWriteVerb(segment.split(WORD_SEPARATORS))
        ? firstProtected(segment.split(WORD_SEPARATORS), cwd, projectRoot)
        : null);
    if (hit) return hit;
  }
  return null;
}

/**
 * First `.env` file (not `.env.*.example`) a shell command names as an argument or a
 * redirection source, whatever the verb: unlike the other protected paths, secrets must not
 * be read either (`cat .env`, `cp .env x`, `grep KEY .env`, `node -e "..." .env`).
 * Best effort, like protectedPathInCommand: it matches the literal file name in the command
 * and cannot see through globs (`cat .e*`), variables or command substitution.
 * Only files inside the project are checked.
 * @param {string} command
 * @param {string} cwd directory the command runs from
 * @param {string} projectRoot
 * @returns {string | null}
 */
export function envFileInCommand(command, cwd, projectRoot) {
  if (typeof command !== 'string') return null;

  for (const token of command.split(WORD_SEPARATORS)) {
    // A leading `^` is a regex anchor (`grep -E '^\.env'`), never a file name. A leading `\` is not
    // skipped: `cat \.env` is a valid way to name the file.
    if (!token || token.startsWith('-') || token.startsWith('^')) continue;
    // Both separators: a Windows path in a command may use either, whatever the OS running the hook.
    const baseName = token.split(/[\\/]/).pop() ?? '';
    if (!isProtectedEnvFile(baseName)) continue;

    // A leading `\` is ambiguous: an escaped character in a POSIX shell (`\.env` is `.env` in the
    // current directory) but the drive root for Windows (`D:\.env`). Both readings are checked.
    const candidates = token.startsWith('\\') ? [token, token.slice(1)] : [token];
    for (const candidate of candidates) {
      const relative = path.relative(projectRoot, path.resolve(cwd, candidate)).replaceAll('\\', '/');
      if (!relative.startsWith('../') && !path.isAbsolute(relative)) return relative;
    }
  }
  return null;
}

/**
 * Absolute paths a shell command may write to, with the same best-effort rules as
 * protectedPathInCommand: redirection targets, and every argument of a segment that
 * has a write verb (`rm`, `mv`, `sed -i`...). Over-approximates (`cp a b` gives both).
 * @param {unknown} command
 * @param {string} cwd directory the command runs from
 * @returns {string[]}
 */
export function writtenPathsInCommand(command, cwd) {
  if (typeof command !== 'string') return [];
  const paths = new Set();
  for (const segment of command.split(SEGMENT_SEPARATORS)) {
    const words = segment.split(WORD_SEPARATORS);
    const tokens = [...segment.matchAll(REDIRECT_TARGET)].map((m) => m[1] ?? '');
    if (hasWriteVerb(words)) tokens.push(...words);
    for (const token of tokens) {
      if (token && !token.startsWith('-')) paths.add(path.resolve(cwd, token));
    }
  }
  return [...paths];
}
