/**
* Checks a batch of files before commit. Exit code 0 = the entire batch is valid,
* 1 = at least one check failed (no commit should be made), 2 = usage error.
*
* Usage: yarn node check-batch.mjs [--tests] [--no-typecheck] <file> [<file> ...]
* yarn node check-batch.mjs [--tests] [--no-typecheck] [--staged]
*
* Terminal mode (`--staged`, or no file given): the batch is the git index, i.e. the
* added/modified/renamed files that `git commit` will save (`git diff --cached`). This is the
* mode to run by hand before `git commit` (no git hook or package script calls it in this repository). The targets of relative imports
* are then searched in the index (in addition to HEAD) and an empty batch is not an error.
* Checks read files from the working folder: a partial add (`git add -p`)
* is not taken into account.
*
* The paths are relative to the root of the repository (the script places itself there, wherever it is launched).
* Each check displays a `PASS`, `FAIL` or `SKIP` line, followed by details in case of failure.
*/

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

//Yarn PnP has no node_modules/: resolve package files through the require hook
//(works when this script runs under `yarn node`), falling back to node_modules/.
const nodeRequire = createRequire(import.meta.url);
/** @param {string} bin e.g. "node_modules/eslint/bin/eslint.js" @returns {string|null} */
function resolveBin(bin) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- path built from ROOT and a known layout
  const full = path.join(ROOT, bin);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- same
  if (existsSync(full)) return full;
  const m = bin.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\/(.+)$/);
  if (!m) return null;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- package name from the literal bin argument
    const pkgDir = path.dirname(nodeRequire.resolve(`${m[1]}/package.json`));
    const candidate = path.join(pkgDir, m[2]);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- same
    return existsSync(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

//Fixed Git resolution: don't let the PATH decide which executable to run (S4036).
const gitCandidates = [
  process.env.GIT_BIN,
  process.env.GIT_EXEC_PATH && path.join(process.env.GIT_EXEC_PATH, 'git.exe'),
  process.env.GIT_EXEC_PATH && path.join(process.env.GIT_EXEC_PATH, 'git'),
  process.platform === 'win32' && process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Git', 'cmd', 'git.exe'),
  process.platform === 'win32' && process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Git', 'cmd', 'git.exe'),
  process.platform === 'win32' && process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Git', 'cmd', 'git.exe'),
  '/usr/bin/git',
  '/usr/local/bin/git',
  '/opt/homebrew/bin/git',
  '/bin/git',
]
// eslint-disable-next-line security/detect-non-literal-fs-filename -- candidates are built from explicit absolute paths
.filter((candidate) => typeof candidate === 'string' && existsSync(candidate));
const GIT_BIN = gitCandidates[0];
if (!GIT_BIN) {
  process.exitCode = 2;
  throw new Error('Git not found. Set GIT_BIN to the absolute path of the Git executable.');
}

//Root of the git repository (a git hook is already running from there, a terminal can be in a subfolder).
const toplevel = spawnSync(GIT_BIN, ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
const ROOT = toplevel.status === 0 ? toplevel.stdout.trim() : process.cwd();
process.chdir(ROOT);
const MAX_FILE_BYTES = 90 * 1024 * 1024; // GitHub refuses > 100 MB, we keep a margin
const SECRET_NAMES = {
  test(/** @type {string} */ f) {
    const name = f.split('/').at(-1)?.toLowerCase() || '';
    if (name === '.env' || name.startsWith('.env.') || name === 'id_rsa' || name === 'id_ed25519') return true;
    return /\.(?:pem|p12|pfx|keystore|jks)$/.test(name);
  },
};
const SECRET_CONTENT = /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}/;
const CODE_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts']);
const TEXT_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.css', '.scss', '.html', '.md', '.json', '.jsonc', '.toml']);

const args = process.argv.slice(2);
const withTests = args.includes('--tests');
const withTypecheck = !args.includes('--no-typecheck');
const explicitFiles = args.filter((a) => !a.startsWith('--')).map((f) => f.replaceAll('\\', '/'));
const stagedMode = args.includes('--staged') || explicitFiles.length === 0;

/**Git index files to save (added, copied, modified, renamed), POSIX paths. */
function stagedFiles() {
  const r = spawnSync(GIT_BIN, ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) {
    process.exitCode = 2;
    throw new Error("Unable to read git index (git diff --cached failed).");
  }
  return r.stdout.split('\0').filter(Boolean);
}

const files = stagedMode ? [...new Set([...explicitFiles, ...stagedFiles()])] : explicitFiles;

if (files.length === 0) {
  console.log("No files to check (nothing is indexed: `git add` first).");
  // eslint-disable-next-line n/no-process-exit -- voluntary shutdown at module level, nothing else to execute
  process.exit(0);
}
if (stagedMode) console.log(`Lot : ${files.length} git index file(s).\n`);

let failed = false;
/** @param {'PASS'|'FAIL'|'SKIP'} status @param {string} name @param {string} [detail] */
function report(status, name, detail = '') {
  if (status === 'FAIL') failed = true;
  console.log(`${status}  ${name}`);
  if (detail && status === 'FAIL') console.log(detail.trim().split('\n').map((l) => `      ${l}`).join('\n'));
}

/** @param {string} bin relative path from root @param {string[]} binArgs */
function runNodeBin(bin, binArgs) {
  const full = resolveBin(bin);
  if (!full) return null; // tool not installed: see SKIP report on the calling side
  //Under PnP the child must load the hook to resolve its own dependencies
  //(same mechanism as `yarn run`); harmless when node_modules/ exists.
  const pnpCjs = path.join(ROOT, '.pnp.cjs');
  const env = existsSync(pnpCjs)
    ? { ...process.env, NODE_OPTIONS: [process.env.NODE_OPTIONS, `--require ${pnpCjs}`].filter(Boolean).join(' ') }
    : process.env;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolved above from explicit, known binaries
  const r = spawnSync(process.execPath, [full, ...binArgs], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  return { status: r.status ?? 1, out: `${r.stdout || ''}${r.stderr || ''}` };
}

/** @param {string[]} gitArgs */
function git(gitArgs) {
  const r = spawnSync(GIT_BIN, gitArgs, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status ?? 1, out: r.stdout || '' };
}

const ext = (/** @type {string} */ f) => path.extname(f).toLowerCase();
//The models (templates/) contain __PLACEHOLDERS__ replaced in use: neither lint nor valid JSON,
//nor local references to check (only integrity applies).
const isTemplate = (/** @type {string} */ f) => f.split('/').includes('templates');
// eslint-disable-next-line security/detect-non-literal-fs-filename -- paths come from committed Git list
const byExt = (/** @type {string[]} */ list) => files.filter((f) => list.includes(ext(f)) && existsSync(f) && !isTemplate(f));

// 1. The files exist, are not too big and do not contain secrets.
{
  const problems = [];
  for (const f of files) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths from Git list or user argument
    if (!existsSync(f)) { problems.push(`${f} : not found`); continue; }
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths from Git list or user argument
    if (statSync(f).size > MAX_FILE_BYTES) problems.push(`${f} : more than 90 MB (refused by GitHub)`);
    if (SECRET_NAMES.test(f) && !/\.example$/i.test(f)) problems.push(`${f} : looks like a secret file`);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths from Git list or user argument
    if (TEXT_EXT.has(ext(f)) && statSync(f).size < 2 * 1024 * 1024 && SECRET_CONTENT.test(readFileSync(f, 'utf8'))) {
      problems.push(`${f} : contains what looks like a key or token`);
    }
  }
  problems.length ? report('FAIL', 'integrity (existence, size, secrets)', problems.join('\n')) : report('PASS', 'integrity (existence, size , secrets)');
}

// 2. Linters by extension (same tools as package.json lint:*scripts).
/** @param {string} name @param {string[]} list @param {string} bin @param {string[]} extra */
function lintGroup(name, list, bin, extra = []) {
  if (list.length === 0) return;
  const r = runNodeBin(bin, [...extra, ...list]);
  if (!r) return report('FAIL', name, `${bin} not found: run \`yarn install\` (a missing tool does not constitute validation).`);
  r.status === 0 ? report('PASS', `${name} (${list.length} file(s))`) : report('FAIL', name, r.out);
}
lintGroup('eslint', byExt([...CODE_EXT]), 'node_modules/eslint/bin/eslint.js');
lintGroup('stylelint', byExt(['.css', '.scss']), 'node_modules/stylelint/bin/stylelint.mjs');
lintGroup('htmlhint', byExt(['.html']), 'node_modules/htmlhint/bin/htmlhint');

// 3. Valid JSON (.jsonc accepts comments: ignored here).
for (const f of byExt(['.json'])) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths come from the validated JSON file list
  try { JSON.parse(readFileSync(f, 'utf8')); } catch (e) { report('FAIL', `json ${f}`, String(e)); }
}

// 4. Relative imports: each target must be in the batch or already in HEAD, otherwise the clone breaks.
{
  const inHead = new Set(git(['ls-tree', '-r', '--name-only', 'HEAD']).out.split('\n').filter(Boolean));
  // In terminal mode, the commit contains the entire index: its files are also valid targets.
  const inIndex = stagedMode ? new Set(git(['ls-files']).out.split('\n').filter(Boolean)) : new Set();
  const batch = new Set(files);
  const known = (/** @type {string} */ p) => batch.has(p) || inHead.has(p) || inIndex.has(p);
  const candidates = (/** @type {string} */ base) => [
    base, ...['.js', '.mjs', '.ts', '.mts', '.json', '.scss', '.css'].map((e) => base + e),
    ...['index.js', 'index.ts'].map((i) => `${base}/${i}`),
    path.posix.join(path.posix.dirname(base), `_${path.posix.basename(base)}.scss`),
  ];
  const missing = [];
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths come from the validated file list
  for (const f of files.filter((x) => existsSync(x) && !isTemplate(x) && ['.js', '.mjs', '.ts', '.mts', '.scss', '.css', '.html'].includes(ext(x)))) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- f comes from the validated file list
    const src = readFileSync(f, 'utf8');
    const refs = [];
    if (ext(f) === '.html') {
      for (const m of src.matchAll(/(?:src|href)\s*=\s*["']([^"'#?]+)["']/g)) refs.push(m[1]);
    } else if (ext(f) === '.scss' || ext(f) === '.css') {
      for (const m of src.matchAll(/@(?:use|import|forward)\s+["']([^"']+)["']/g)) refs.push(m[1]);
    } else {
      for (const m of src.matchAll(/(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) refs.push(m[1] || m[2] || m[3]);
    }
    for (const ref of refs) {
      if (/^(https?:|data:|mailto:|node:|\/\/)/.test(ref)) continue;
      const isRel = ref.startsWith('./') || ref.startsWith('../');
      const isRoot = ref.startsWith('/') && ext(f) === '.html';
      if (!isRel && !isRoot) continue; // package or alias (@ts, @scss/...): not resolved here
      const base = isRoot ? ref.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(f), ref));
      // Game images are synced from Cloudflare R2 and intentionally excluded from Git.
      if (base === 'images' || base.startsWith('images/')) continue;
      // Vite serves "/x" from the project root, or from public/ for static files.
      const tries = isRoot ? [...candidates(base), `public/${base}`] : candidates(base);
      if (!tries.some(known)) missing.push(`${f} → ${ref}`);
    }
  }
  missing.length
    ? report('FAIL', "local references (targets missing from batch, index and HEAD)", missing.join('\n'))
    : report('PASS', 'local references resolved (batch + index + HEAD)');
}

// 5. Project typecheck: only errors located in the batch files block.
if (withTypecheck && byExt([...CODE_EXT]).length > 0) {
  // The `typescript` package may be an alias (e.g. npm:@typescript/typescript6) whose binary is `tsc6`, not `tsc`.
  const tscArgs = ['--noEmit', '--pretty', 'false'];
  const r = runNodeBin('node_modules/typescript/bin/tsc', tscArgs) ?? runNodeBin('node_modules/typescript/bin/tsc6', tscArgs);
  if (!r) {
    report('FAIL', 'typecheck', 'tsc not found: run `yarn install`.');
  } else {
    const mine = r.out.split('\n').filter((l) => files.some((f) => l.replaceAll('\\', '/').startsWith(`${f}(`)));
    mine.length ? report('FAIL', 'typecheck (errors in batch)', mine.join('\n')) : report('PASS', 'typecheck (no errors in the batch)');
  }
} else {
  report('SKIP', 'typecheck (no JS/TS file or --no-typecheck)');
}

// 6. Batch-related testing (option --tests) : vitest related.
if (withTests && byExt([...CODE_EXT]).length > 0) {
  const r = runNodeBin('node_modules/vitest/vitest.mjs', ['related', '--run', '--passWithNoTests', ...byExt([...CODE_EXT])]);
  if (!r) report('FAIL', 'related tests', 'vitest not found: run `yarn install`.');
  else r.status === 0 ? report('PASS', 'related tests (vitest related)') : report('FAIL', 'related tests (vitest related)', r.out.split('\n').slice(-60).join('\n'));
} else {
  report('SKIP', 'linked tests (option --tests not requested)');
}

console.log(failed ? '\nRESULT: FAILURE — do not commit this batch.' : '\nRESULT: OK — the batch can be committed.');
process.exitCode = failed ? 1 : 0;
