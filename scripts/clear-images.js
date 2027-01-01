// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

// Cleans the game asset tree: keeps images where they are, moves videos to a separate
// directory and deletes everything whose extension is neither an image nor a video.
//
//   pnpm run clean:images            dry run: only prints the plan
//   pnpm run clean:images -- --apply --prune-empty
//   node scripts/clear-images.js --dir=resources/images --video-dir=resources/video
//                                --keep-ext=psd,ai
//
// `resources/` is not stored in git (hosted on Cloudflare R2), so stray files there are
// invisible to review: this script is run before `pnpm run package:assets` to keep the bundles
// free of non-asset files. Videos move to `resources/video`, a `room` segment of their path
// is dropped (the engine stores room videos in per-room folders, the video tree is flat).
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync } from 'node:fs';
import { mkdir, rename } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Extensions kept in place. */
const IMAGE_EXTENSIONS = new Set([
  '.avif', '.bmp', '.gif', '.ico', '.jfif', '.jpeg', '.jpg', '.png', '.svg', '.tif', '.tiff', '.webp',
]);

/** Extensions moved to the video directory. */
const VIDEO_EXTENSIONS = new Set(['.avi', '.m4v', '.mkv', '.mov', '.mp4', '.mpg', '.mpeg', '.webm', '.wmv']);

/** Defaults of the command line, also the shape `run` works with. */
const DEFAULT_OPTIONS = {
  apply: false,
  pruneEmpty: false,
  dir: 'resources/images',
  videoDir: 'resources/video',
  keepExt: new Set(),
};

/**
 * Per-run counters, and everything the file handlers need.
 * @typedef {Object} RunContext
 * @property {ReturnType<typeof parseArgs>} options Parsed command line.
 * @property {string} root Working directory the displays are relative to.
 * @property {string} dir Directory being cleaned.
 * @property {string} videoDir Directory the videos move to.
 * @property {(message: string) => void} log
 * @property {Map<string, number>} sizes Byte size per file, captured before any change.
 * @property {{ moved: number, deleted: number, duplicates: number, conflicts: number, movedBytes: number, deletedBytes: number, duplicateBytes: number }} stats
 */

/**
 * Parses the command line.
 * @param {string[]} args arguments after the script name
 * @returns {{ apply: boolean, pruneEmpty: boolean, dir: string, videoDir: string, keepExt: Set<string> }}
 * @throws {Error} on an unknown argument
 */
export function parseArgs(args) {
  /** @type {{ apply: boolean, pruneEmpty: boolean, dir: string, videoDir: string, keepExt: Set<string> }} */
  const options = { ...DEFAULT_OPTIONS, keepExt: new Set() };
  for (const arg of args) {
    if (arg === '--') continue; // some runners forward a separator first
    if (arg === '--apply') { options.apply = true; continue; }
    if (arg === '--prune-empty') { options.pruneEmpty = true; continue; }
    if (arg.startsWith('--dir=')) { options.dir = arg.slice('--dir='.length); continue; }
    if (arg.startsWith('--video-dir=')) { options.videoDir = arg.slice('--video-dir='.length); continue; }
    if (arg.startsWith('--keep-ext=')) {
      options.keepExt = new Set(
        arg
          .slice('--keep-ext='.length)
          .split(',')
          .map((extension) => extension.trim().toLowerCase())
          .filter((extension) => extension.length > 0)
          .map((extension) => (extension.startsWith('.') ? extension : `.${extension}`)),
      );
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

/**
 * Formats a byte count for the plan summary.
 * @param {number} bytes
 * @returns {string} like `512 B`, `2.0 kB`, `3.0 MB`
 */
export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['kB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let index = -1;
  do {
    value /= 1024;
    index++;
  } while (value >= 1024 && index < units.length - 1);
  return `${value.toFixed(1)} ${units[index]}`;
}

/**
 * Path of a video inside the video directory: a leading `room` segment is dropped
 * (case-insensitive), any other path is kept as is.
 * @param {string} relativePath path of the video inside the cleaned directory
 * @returns {string}
 */
export function videoRelativePath(relativePath) {
  const segments = relativePath.split(sep);
  const [first] = segments;
  if (segments.length > 1 && first?.toLowerCase() === 'room') segments.shift();
  return segments.join(sep);
}

/**
 * Moves a file, creating the destination directories.
 * @param {string} from absolute path of the file
 * @param {string} to absolute path of the destination
 */
export async function moveFile(from, to) {
  await mkdir(join(to, '..'), { recursive: true });
  await rename(from, to);
}

/**
 * Walks a directory tree, collecting files and directories.
 * @param {string} root absolute path to start from
 * @returns {{ files: string[], dirs: string[] }} absolute paths, dirs in pre-order
 */
function walkTree(root) {
  /** @type {string[]} */
  const files = [];
  /** @type {string[]} */
  const dirs = [];
  /**
   * @param {string} current absolute path of the directory to walk
   */
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        dirs.push(path);
        walk(path);
      } else if (entry.isFile()) {
        files.push(path);
      }
    }
  };
  walk(root);
  return { files, dirs };
}

/**
 * Resolves the cleaned and video directories, refusing anything unsafe.
 * @param {ReturnType<typeof parseArgs>} options
 * @param {string} root absolute working directory
 * @returns {{ error: string | null, dir: string, videoDir: string }}
 */
function validateTargets(options, root) {
  const dir = resolve(root, options.dir);
  const videoDir = resolve(root, options.videoDir);
  if (dir === root || !dir.startsWith(root + sep)) {
    return { error: `Refusing --dir: "${options.dir}" must stay inside the working directory`, dir, videoDir };
  }
  if (videoDir === root || !videoDir.startsWith(root + sep)) {
    return { error: `Refusing --video-dir: "${options.videoDir}" must stay inside the working directory`, dir, videoDir };
  }
  if (dir.startsWith(videoDir + sep) || videoDir.startsWith(dir + sep)) {
    return {
      error: `Refusing: --dir and --video-dir must not contain each other ("${options.dir}", "${options.videoDir}")`,
      dir,
      videoDir,
    };
  }
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    return { error: `Directory not found: ${options.dir}`, dir, videoDir };
  }
  return { error: null, dir, videoDir };
}

/**
 * Moves a video to its destination, or reports a duplicate / a conflicting file.
 * @param {string} path absolute path of the video
 * @param {RunContext} context
 */
function handleVideo(path, context) {
  const { options, log, stats } = context;
  const verb = options.apply ? '' : 'would ';
  const to = join(context.videoDir, videoRelativePath(relative(context.dir, path)));
  const size = context.sizes.get(path) ?? 0;
  if (existsSync(to)) {
    if (readFileSync(path).equals(readFileSync(to))) {
      log(`${verb}remove duplicate of ${relative(context.dir, path)} (identical file already at the destination)`);
      if (options.apply) {
        rmSync(path);
        stats.duplicates++;
        stats.duplicateBytes += size;
      }
      return;
    }
    stats.conflicts++;
    log(`CONFLICT: ${relative(context.dir, path)} differs from the file already at ${relative(context.root, to)}; left in place`);
    return;
  }
  log(`${verb}move   ${relative(context.dir, path)} -> ${relative(context.root, to)}`);
  if (options.apply) {
    mkdirSync(join(to, '..'), { recursive: true });
    renameSync(path, to);
    stats.moved++;
    stats.movedBytes += size;
  }
}

/**
 * Deletes a file whose extension is neither an image nor a video.
 * @param {string} path absolute path of the file
 * @param {RunContext} context
 */
function handleNonAsset(path, context) {
  const { options, log, stats } = context;
  const verb = options.apply ? '' : 'would ';
  const size = context.sizes.get(path) ?? 0;
  log(`${verb}delete  ${relative(context.dir, path)} (${formatSize(size)})`);
  if (options.apply) {
    rmSync(path);
    stats.deleted++;
    stats.deletedBytes += size;
  }
}

/**
 * Applies the plan to one file: kept, moved, deleted, duplicate or conflict.
 * @param {string} path absolute path of the file
 * @param {RunContext} context
 */
function processFile(path, context) {
  const extension = extname(path).toLowerCase();
  if (context.options.keepExt.has(extension)) return;
  if (VIDEO_EXTENSIONS.has(extension)) {
    handleVideo(path, context);
    return;
  }
  if (!IMAGE_EXTENSIONS.has(extension)) handleNonAsset(path, context);
}

/**
 * Removes the directories the clean left empty, deepest first so a chain collapses in one pass.
 * @param {string[]} dirs absolute paths collected by the walk, in pre-order
 * @param {RunContext} context
 */
function pruneEmptyDirs(dirs, context) {
  for (const path of [...dirs].sort((a, b) => b.length - a.length)) {
    if (readdirSync(path).length === 0) {
      rmdirSync(path);
      context.log(`removed empty directory ${relative(context.root, path)}`);
    }
  }
}

/**
 * Cleans the directory: dry run by default, destructive with `--apply`.
 * @param {string[]} args command line arguments
 * @param {{ cwd?: string, log?: (message: string) => void, logError?: (message: string) => void }} [io]
 * @returns {Promise<number>} process exit code: 0 ok, 1 refused or conflicts
 */
export async function run(args, { cwd = process.cwd(), log = console.log, logError = console.error } = {}) {
  /** @type {ReturnType<typeof parseArgs>} */
  let parsed;
  try {
    parsed = parseArgs(args);
  } catch (error) {
    logError(error instanceof Error ? error.message : String(error));
    return 1;
  }
  const root = resolve(cwd);
  const targets = validateTargets(parsed, root);
  if (targets.error) {
    logError(targets.error);
    return 1;
  }

  const { files, dirs } = walkTree(targets.dir);
  /** @type {RunContext} */
  const context = {
    options: parsed,
    root,
    dir: targets.dir,
    videoDir: targets.videoDir,
    log,
    sizes: new Map(files.map((path) => [path, statSync(path).size])),
    stats: { moved: 0, deleted: 0, duplicates: 0, conflicts: 0, movedBytes: 0, deletedBytes: 0, duplicateBytes: 0 },
  };

  log(`${parsed.apply ? 'Cleaning' : 'Dry run on'} ${relative(root, targets.dir)} (${files.length} file(s))`);
  for (const path of files) processFile(path, context);
  if (parsed.apply && parsed.pruneEmpty) pruneEmptyDirs(dirs, context);

  const { stats } = context;
  if (parsed.apply) {
    log(
      `Done. ${stats.moved} video(s) moved (${formatSize(stats.movedBytes)}), `
        + `${stats.deleted} file(s) deleted (${formatSize(stats.deletedBytes)}), `
        + `${stats.duplicates} duplicate(s) removed (${formatSize(stats.duplicateBytes)}).`,
    );
  } else {
    log('Nothing was changed (dry run).');
  }
  return stats.conflicts > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await run(process.argv.slice(2));
}
