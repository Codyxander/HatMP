/**
 * PreToolUse hook — REUSE licensing check before a commit
 *
 * Runs `reuse lint` (https://reuse.software) when Claude is about to run `git commit`, and blocks
 * the commit (exit code 2, reported back to Claude) while a file has no licensing information:
 * every file needs an SPDX header or an entry in REUSE.toml (see "Licensing" in AGENTS.md, the main
 * reference; CLAUDE.md is read only when AGENTS.md is absent).
 * The check itself lives in ./lib/reuse-lint.js, shared with the Codex and Vibe hooks.
 *
 * Receives the tool call as JSON on stdin. Any other command passes through untouched. When
 * `uvx` (from uv) is not installed, the commit is let through with a warning: a missing tool must
 * not block every commit.
 *
 * Terminal mode (`--cli`): for a person committing from a terminal, typically through the git hook
 * `.githooks/pre-commit` or `<pm-run> check:reuse`. Nothing is read from stdin, the check always
 * runs, the messages go to the terminal and a failure exits with 1 (what makes git abort the
 * commit). `git commit --no-verify` skips the git hook.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isGitCommit, runReuseLint } from './lib/reuse-lint.js';

const CLI_MODE = process.argv.includes('--cli');

// In terminal mode the project root is the one of the git repository the command runs in (a git
// hook runs from the top level), falling back to the repository holding this file.
const PROJECT_ROOT = CLI_MODE
  ? process.cwd()
  : process.env.CLAUDE_PROJECT_DIR ||
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

if (CLI_MODE) {
  const result = runReuseLint(PROJECT_ROOT, { audience: 'human' });
  if (result.status === 'ok') {
    console.log('REUSE: OK');
  } else if (result.status === 'skipped') {
    console.warn(result.message);
  } else {
    console.error(result.message);
    process.exitCode = 1;
  }
} else {
  runAsClaudeHook();
}

function runAsClaudeHook() {
  let input = '';
  process.stdin.on('data', (chunk) => (input += chunk));
  process.stdin.on('end', () => {
    let command = '';
    try {
      command = JSON.parse(input).tool_input?.command ?? '';
    } catch {
      process.exit(0); // not a tool call we understand: let it through
    }
    if (!isGitCommit(command)) process.exit(0);

    const result = runReuseLint(PROJECT_ROOT);
    if (result.status === 'skipped') {
      console.log(JSON.stringify({ systemMessage: result.message }));
    } else if (result.status === 'failed') {
      process.stderr.write(`${result.message}\n`);
      process.exit(2);
    }
    process.exit(0);
  });
}
