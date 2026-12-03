// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// Cleans resources/images:
//   - moves every .mp4 to resources/video, dropping the leading "room/" segment
//     (images/room/200_frontOffice/a.mp4 -> video/200_frontOffice/a.mp4);
//   - deletes every other file that is not an image (by extension, case-insensitive; files
//     without an extension count as non-images) and every .gitignore.
//
// A video is never overwritten: if the destination already holds the same bytes the source is
// just a duplicate and is removed; if it holds different bytes the source is left in place and
// reported as a conflict.
//
// Dry run by default: nothing is changed unless --apply is passed.
//
//   pnpm clean:images                          # list what would be moved / deleted
//   pnpm clean:images --apply               # actually do it
//   pnpm clean:images --keep-ext=psd        # keep the .psd files instead of deleting them
//   pnpm clean:images --prune-empty         # also remove directories left empty
//   pnpm clean:images --dir=resources/other # clean another directory
//   pnpm clean:images --video-dir=resources/other-video
import { copyFile, mkdir, readFile, readdir, rename, rmdir, stat, unlink } from 'node:fs/promises';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.bmp', '.svg', '.ico']);
const VIDEO_EXTENSIONS = new Set(['.mp4']);
const DEFAULT_DIR = 'resources/images';
const DEFAULT_VIDEO_DIR = 'resources/video';

/**
 * @param {string[]} argv
 * @returns {{ apply: boolean, pruneEmpty: boolean, dir: string, videoDir: string, keepExt: Set<string> }}
 * @throws {Error} on an argument it does not know
 */
export function parseArgs(argv) {
  const options = { apply: false, pruneEmpty: false, dir: DEFAULT_DIR, videoDir: DEFAULT_VIDEO_DIR, keepExt: new Set() };
  for (const arg of argv) {
    if (arg === '--') {
      continue; // some runners forward the `--` separator to the script as-is
    } else if (arg === '--apply') {
      options.apply = true;
    } else if (arg === '--prune-empty') {
      options.pruneEmpty = true;
    } else if (arg.startsWith('--dir=')) {
      options.dir = arg.slice('--dir='.length);
    } else if (arg.startsWith('--video-dir=')) {
      options.videoDir = arg.slice('--video-dir='.length);
    } else if (arg.startsWith('--keep-ext=')) {
      addKeepExtensions(arg.slice('--keep-ext='.length), options.keepExt);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

/**
 * @param {string} value
 * @param {Set<string>} keepExt
 */
function addKeepExtensions(value, keepExt) {
  for (const ext of value.split(',')) {
    const clean = ext.trim().toLowerCase().replace(/^\./, '');
    if (clean) keepExt.add(`.${clean}`);
  }
}

/**
 * Walks `dir` without following symbolic links. A directory is listed after its content.
 * @param {string} dir
 * @returns {Promise<{ files: string[], directories: string[] }>}
 */
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const found = await Promise.all(
    entries.map(async (entry) => {
      const path = join(dir, entry.name);
      if (entry.isSymbolicLink()) return { files: [], directories: [] };
      if (entry.isDirectory()) {
        const inner = await walk(path);
        return { files: inner.files, directories: [...inner.directories, path] };
      }
      return { files: entry.isFile() ? [path] : [], directories: [] };
    })
  );
  return {
    files: found.flatMap((item) => item.files),
    directories: found.flatMap((item) => item.directories),
  };
}

/** @param {number} bytes */
export function formatSize(bytes) {
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${bytes} B`;
}

/**
 * @param {string} dir
 * @returns {Promise<boolean>}
 */
async function isDirectory(dir) {
  try {
    return (await stat(dir)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Where a video goes in the video directory: the path relative to the images directory,
 * minus a leading "room" segment (the video tree is organised by room folder directly).
 * @param {string} relativePath
 * @returns {string}
 */
export function videoRelativePath(relativePath) {
  const parts = relativePath.split(sep);
  if (parts.length > 1 && parts[0]?.toLowerCase() === 'room') parts.shift();
  return join(...parts);
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {Promise<boolean>}
 */
async function sameContent(a, b) {
  if ((await stat(a)).size !== (await stat(b)).size) return false;
  return (await readFile(a)).equals(await readFile(b));
}

/** @param {unknown} error */
const messageOf = (error) => {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : (JSON.stringify(error) ?? 'unknown error');
};

/**
 * Moves a file, copying then deleting when rename crosses devices.
 * @param {string} from
 * @param {string} to
 */
export async function moveFile(from, to) {
  await mkdir(dirname(to), { recursive: true });
  try {
    await rename(from, to);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EXDEV') throw error;
    await copyFile(from, to);
    await unlink(from);
  }
}

/**
 * What to do with a video: a plain move, a duplicate of what is already at the destination
 * (removed), or a conflict (different bytes: left in place).
 * @param {string} path
 * @param {string} target
 * @returns {Promise<'move' | 'duplicate' | 'conflict'>}
 */
async function moveStatus(path, target) {
  try {
    return (await sameContent(path, target)) ? 'duplicate' : 'conflict';
  } catch {
    return 'move'; // destination does not exist yet
  }
}

/**
 * @param {string} root directory to clean
 * @param {string} videoRoot where the videos go
 * @param {ReturnType<typeof parseArgs>} options
 */
async function buildPlan(root, videoRoot, options) {
  const { files, directories } = await walk(root);
  const sizes = await Promise.all(files.map(async (path) => (await stat(path)).size));

  /** @type {{ path: string, size: number }[]} */
  const toDelete = [];
  /** @type {{ path: string, size: number, target: string, status: 'move' | 'duplicate' | 'conflict' }[]} */
  const toMove = [];
  let kept = 0;

  for (const [index, path] of files.entries()) {
    const ext = extname(path).toLowerCase();
    const size = sizes[index] ?? 0;
    if (VIDEO_EXTENSIONS.has(ext) && !options.keepExt.has(ext)) {
      const target = join(videoRoot, videoRelativePath(relative(root, path)));
      toMove.push({ path, size, target, status: 'move' });
    } else if (basename(path).toLowerCase() === '.gitignore' || !(IMAGE_EXTENSIONS.has(ext) || options.keepExt.has(ext))) {
      toDelete.push({ path, size });
    } else {
      kept += 1;
    }
  }

  // One video at a time on purpose: a comparison reads both files whole, so comparing them all
  // at once would hold several big videos in memory.
  for (const item of toMove) {
    item.status = await moveStatus(item.path, item.target); // NOSONAR
  }
  return { toDelete, toMove, directories, kept };
}

/**
 * @param {Awaited<ReturnType<typeof buildPlan>>} plan
 * @param {{ options: ReturnType<typeof parseArgs>, root: string, videoRoot: string, cwd: string, log: (message: string) => void }} context
 */
function logPlan({ toDelete, toMove, kept }, { options, root, videoRoot, cwd, log }) {
  const keptNote = options.keepExt.size ? ` (extensions kept on request: ${[...options.keepExt].join(', ')})` : '';
  const prefix = options.apply ? '' : 'would ';
  log(`${options.apply ? 'Cleaning' : 'Dry run on'} ${relative(cwd, root)} (videos -> ${relative(cwd, videoRoot)})`);
  log(`Kept: ${kept} file(s)${keptNote}`);

  for (const { path, size, target, status } of toMove) {
    const verb = { move: 'move', duplicate: 'remove duplicate of', conflict: 'CONFLICT, left in place, differs from' }[status];
    log(`  ${prefix}${verb}  ${relative(root, path)}  ->  ${relative(cwd, target)}  (${formatSize(size)})`);
  }
  for (const { path, size } of toDelete) {
    log(`  ${options.apply ? 'delete' : 'would delete'}  ${relative(root, path)}  (${formatSize(size)})`);
  }

  const count = (/** @type {string} */ status) => toMove.filter((m) => m.status === status).length;
  log(`\nVideos: ${count('move')} to move, ${count('duplicate')} duplicate(s) to remove, ${count('conflict')} conflict(s).`);
  log(`Other files to delete: ${toDelete.length} (${formatSize(toDelete.reduce((sum, f) => sum + f.size, 0))}).`);
}

/**
 * Moves the videos, removes the duplicates and deletes the other files.
 * @param {Awaited<ReturnType<typeof buildPlan>>} plan
 * @param {string} root
 * @param {(message: string) => void} logError
 * @returns {Promise<number>} number of operations that failed
 */
async function applyPlan({ toMove, toDelete }, root, logError) {
  let failed = 0;
  /**
   * @param {string} path
   * @param {() => Promise<void>} operation
   */
  const attempt = async (path, operation) => {
    try {
      await operation();
    } catch (error) {
      failed += 1;
      logError(`  failed: ${relative(root, path)} (${messageOf(error)})`);
    }
  };

  // One operation at a time on purpose: a fixed order keeps the log readable, and a cross-device
  // move copies the file, so running thousands at once would open thousands of files.
  for (const { path, target, status } of toMove) {
    if (status === 'duplicate') await attempt(path, () => unlink(path)); // NOSONAR
    else if (status === 'move') await attempt(path, () => moveFile(path, target)); // NOSONAR
  }
  for (const { path } of toDelete) {
    await attempt(path, () => unlink(path)); // NOSONAR
  }
  return failed;
}

/**
 * Removes the directories left empty, deepest first, so a parent emptied by its child being
 * removed goes too. That order is why it cannot run in parallel.
 * @param {string[]} directories
 * @returns {Promise<number>} number of directories removed
 */
async function pruneEmptyDirectories(directories) {
  let removed = 0;
  for (const dir of directories.toSorted((a, b) => b.length - a.length)) {
    try {
      await rmdir(dir); // NOSONAR — fails on a non-empty directory, which is what we want
      removed += 1;
    } catch {
      // not empty, keep it
    }
  }
  return removed;
}

/**
 * Never operate on the project root or outside of it, whatever --dir says.
 * @param {string} cwd
 * @param {string} root
 * @param {string} videoRoot
 * @returns {string | null} what is wrong, or null
 */
function checkDirectories(cwd, root, videoRoot) {
  /** @type {Array<[string, string]>} */
  const checked = [['--dir', root], ['--video-dir', videoRoot]];
  for (const [label, path] of checked) {
    if (path === cwd || !path.startsWith(cwd + sep)) {
      return `Refusing ${label} "${path}": it must be a sub-directory of ${cwd}.`;
    }
  }
  if (videoRoot === root || videoRoot.startsWith(root + sep) || root.startsWith(videoRoot + sep)) {
    return '--dir and --video-dir must not contain each other.';
  }
  return null;
}

/**
 * @param {string[]} argv arguments after the script name
 * @param {{ cwd?: string, log?: (message: string) => void, logError?: (message: string) => void }} [io]
 *   `cwd` is the base of the relative --dir / --video-dir, and the directory they must stay inside.
 * @returns {Promise<number>} the process exit code
 */
export async function run(argv, { cwd = process.cwd(), log = console.log, logError = console.error } = {}) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    logError(messageOf(error));
    return 1;
  }
  const root = resolve(cwd, options.dir);
  const videoRoot = resolve(cwd, options.videoDir);

  const problem = checkDirectories(cwd, root, videoRoot);
  if (problem) {
    logError(problem);
    return 1;
  }
  if (!(await isDirectory(root))) {
    logError(`Directory not found: ${root}`);
    return 1;
  }

  const plan = await buildPlan(root, videoRoot, options);
  logPlan(plan, { options, root, videoRoot, cwd, log });
  const conflicts = plan.toMove.filter((m) => m.status === 'conflict').length;

  if (!options.apply) {
    log('Nothing was changed. Re-run with --apply to do it.');
    return conflicts ? 1 : 0;
  }

  const failed = await applyPlan(plan, root, logError);
  const failedNote = failed ? `, ${failed} operation(s) failed` : '';
  const conflictNote = conflicts ? `, ${conflicts} conflict(s) left in place` : '';
  log(`Done${failedNote}${conflictNote}.`);

  if (options.pruneEmpty) {
    const removed = await pruneEmptyDirectories(plan.directories);
    log(`Removed ${removed} empty director${removed === 1 ? 'y' : 'ies'}.`);
  }
  return failed || conflicts ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await run(process.argv.slice(2));
}
