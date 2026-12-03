/**
 * REUSE licensing check shared by the Claude Code, Codex and Mistral Vibe
 * pre-commit hooks (.claude/hooks, .codex/hooks and .vibe/hooks all import this
 * file): each hook only adapts the result to its tool's protocol.
 *
 * Runs `reuse lint` (https://reuse.software): every file needs an SPDX header or
 * an entry in REUSE.toml (see "Licensing" in AGENTS.md, the main reference; CLAUDE.md is read only when
 * AGENTS.md is absent).
 */

import { spawnSync } from 'node:child_process';

// Word by word instead of one regex: the regex form needs nested quantifiers to skip the
// options, which trips security/detect-unsafe-regex (catastrophic backtracking).
const SEGMENT_SEPARATORS = /[;&|()\n]/;
const WORD_SEPARATORS = /[\s'"`]+/;

/**
 * True when one command segment runs `git commit`, possibly with options before the subcommand
 * (`git -c x=y commit`, `git --no-pager commit`). Each word between `git` and `commit` must be an
 * option or the value right after one.
 * @param {string[]} words
 */
function segmentCommits(words) {
    for (let start = words.indexOf('git'); start !== -1; start = words.indexOf('git', start + 1)) {
        for (let i = start + 1; i < words.length; i++) {
            const word = words[i] ?? '';
            if (word === 'commit') return true;
            const isOption = word.startsWith('-');
            const isOptionValue = (words[i - 1] ?? '').startsWith('-');
            if (!isOption && !isOptionValue) break;
        }
    }
    return false;
}

/**
 * True when a shell command runs `git commit`, alone or after another command
 * (`git add . && git commit -m ...`).
 * @param {unknown} command
 */
export function isGitCommit(command) {
    if (typeof command !== 'string') return false;
    return command
        .split(SEGMENT_SEPARATORS)
        .some((segment) => segmentCommits(segment.split(WORD_SEPARATORS).filter(Boolean)));
}

/**
 * Files listed under "MISSING COPYRIGHT AND LICENSING INFORMATION" in the `reuse lint` output.
 * @param {string} output
 * @returns {string[]}
 */
function missingFiles(output) {
    const start = output.indexOf('# MISSING COPYRIGHT AND LICENSING INFORMATION');
    if (start === -1) return [];
    const end = output.indexOf('\n# ', start + 1);
    return output
        .slice(start, end === -1 ? undefined : end)
        .split(/\r?\n/)
        .filter((line) => line.startsWith('* '))
        .map((line) => line.slice(2).trim());
}

/**
 * Other problems of the summary (invalid expressions, unused or missing licence texts...).
 * @param {string} output
 * @returns {string[]}
 */
function otherProblems(output) {
    return output
        .split(/\r?\n/)
        .filter((line) => /^\* (Bad|Deprecated|Missing|Unused) licenses|^\* Invalid SPDX|^\* Read errors/.test(line))
        .filter((line) => !line.trim().endsWith(': 0'))
        .map((line) => line.slice(2).trim());
}

/** Backslashes to slashes, so that `reuse` paths (native separators) match `git` paths. */
const toPosix = (/** @type {string} */ file) => file.replaceAll('\\', '/');

/**
 * Files of the git index (tracked or staged), as POSIX paths. `reuse lint` scans the whole working
 * tree (untracked files, build output that nested .gitignore files hide from git but not always from
 * reuse on Windows), while a commit only contains the index: only these files can block it.
 * Returns `null` when git is unavailable, so the caller keeps the unfiltered result.
 * @param {string} projectRoot
 * @returns {Set<string> | null}
 */
function indexFiles(projectRoot) {
    const result = spawnSync('git', ['ls-files', '-z'], { cwd: projectRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); // NOSONAR
    if (result.error || result.status !== 0) return null;
    return new Set(result.stdout.split('\0').filter(Boolean).map(toPosix));
}

/**
 * Licences reported as "MISSING LICENSES" with the files that use them:
 * `'MIT' found in:` followed by `* path` lines.
 * @param {string} output
 * @returns {Map<string, string[]>}
 */
function missingLicenseUsers(output) {
    const users = new Map();
    const start = output.indexOf('# MISSING LICENSES');
    if (start === -1) return users;
    const end = output.indexOf('\n# ', start + 1);
    let current = null;
    for (const line of output.slice(start, end === -1 ? undefined : end).split(/\r?\n/)) {
        const header = /^'(.+)' found in:/.exec(line);
        if (header) {
            current = header[1];
            users.set(current, []);
        } else if (current && line.startsWith('* ')) {
            users.get(current).push(line.slice(2).trim());
        }
    }
    return users;
}

/**
 * Runs `reuse lint` from the project root.
 * - `ok`: the project is compliant;
 * - `skipped`: `uvx` (from uv) is missing or timed out, `message` is a warning for the user
 *   (a missing tool must not block every commit);
 * - `failed`: `message` lists the problems, meant to be reported back to the agent.
 * @param {string} projectRoot
 * @param {{ audience?: 'agent' | 'human' }} [options] who reads the message of a failure: an agent
 *   (default, the pre-commit hooks of the AI tools) or a person at a terminal (git hook, `--cli`)
 * @returns {{ status: 'ok' } | { status: 'skipped' | 'failed', message: string }}
 */
export function runReuseLint(projectRoot, { audience = 'agent' } = {}) {
    // `uvx` is resolved through PATH on purpose (S4036 reviewed): this local dev hook runs on each
    // contributor's machine, where uv lives in a different place, and anyone able to write to the
    // user's PATH can already run code as that user.
    const result = spawnSync('uvx', ['--from', 'reuse[charset-normalizer]', 'reuse', 'lint'], { // NOSONAR
        cwd: projectRoot,
        encoding: 'utf8',
        timeout: 110_000,
    });

    if (result.error) {
        return {
            status: 'skipped',
            message: `REUSE check skipped before the commit (${result.error.message}). Install uv (https://docs.astral.sh/uv/) to enable it.`,
        };
    }
    if (result.status === 0) return { status: 'ok' };

    const output = `${result.stdout}\n${result.stderr}`;
    const tracked = indexFiles(projectRoot);
    const inIndex = (/** @type {string} */ file) => tracked === null || tracked.has(toPosix(file));
    const files = missingFiles(output).filter(inIndex);
    let problems = otherProblems(output);
    if (tracked !== null) {
        // "Missing licenses" only matters when a file of the index uses the missing licence.
        const users = missingLicenseUsers(output);
        const blocking = [...users].filter(([, paths]) => paths.some(inIndex)).map(([id]) => id);
        problems = problems.filter((problem) => !problem.startsWith('Missing licenses'));
        if (blocking.length) problems.push(`Missing licenses: ${blocking.join(', ')}`);
        // Everything reported is outside the index: nothing in this commit is affected.
        if (!files.length && problems.length === 0) return { status: 'ok' };
    }
    // A licence text that no tracked file references yet (LicenseRef-FF5-All-Rights-Reserved is declared in
    // REUSE.toml for src/js/legacy, which is not in the repository yet) must not block a commit.
    if (!files.length && problems.length > 0 && problems.every((problem) => problem.startsWith('Unused licenses'))) {
        return { status: 'skipped', message: `REUSE: ${problems.join('; ')} (allowed, the commit goes on).` };
    }
    const lines = ['Commit blocked: the project is not REUSE-compliant (`reuse lint` failed).'];
    if (files.length) {
        lines.push('', 'Files without copyright and licensing information:', ...files.map((file) => `  - ${file}`));
    }
    if (problems.length) lines.push('', 'Other problems:', ...problems.map((problem) => `  - ${problem}`));
    if (!files.length && !problems.length) lines.push('', output.trim().split(/\r?\n/).slice(-15).join('\n'));
    if (audience === 'human') {
        lines.push(
            '',
            'Fix: add an SPDX header to each file (see "Licensing" in AGENTS.md), or an entry in REUSE.toml for',
            'files that cannot carry a comment (JSON, images, SKILL.md). Then commit again',
            '(`git commit --no-verify` skips this check).'
        );
    } else {
        lines.push(
            '',
            'Fix: add an SPDX header to each file (see "Licensing" in AGENTS.md, or CLAUDE.md when it is absent), or an',
            'entry in REUSE.toml for files that cannot carry a comment (JSON, images, SKILL.md). Ask the user who',
            'owns a file before choosing its licence. Then run the commit again.'
        );
    }
    return { status: 'failed', message: lines.join('\n') };
}
