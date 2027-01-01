// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

import { readdir, stat, mkdir, readFile, rm } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { dirname, join, relative, resolve, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import dotenv from 'dotenv';
import { ZipArchive } from 'archiver';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import sharp from 'sharp';

// Standalone script, not loaded through Vite (which auto-reads .env* for app
// code) — mirrors the same .env / .env.local load order as playwright.config.ts.
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: resolve(rootDir, '.env'), quiet: true });
dotenv.config({ path: resolve(rootDir, '.env.local'), quiet: true });

const ANDROID_MAX_DIMENSION = 1280;
const ANDROID_JPEG_QUALITY = 75;
const ANDROID_WEBP_QUALITY = 75;
// PNG stays lossless on purpose. `palette: true` quantizes to at most 256 colours, which bands
// gradients and fringes the soft alpha edges of the layered character sprites (mainChar/).
// The size win of the Android variant comes from the resize, not from the PNG encoder.
const ANDROID_PNG_COMPRESSION_LEVEL = 9;
const RASTER_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

/**
 * @param {Buffer} buffer
 * @param {string} ext
 * @returns {Promise<Buffer>}
 */
export async function compressForAndroid(buffer, ext) {
  const normalizedExt = ext.toLowerCase();
  if (!RASTER_EXTENSIONS.has(normalizedExt)) return buffer;

  const resized = sharp(buffer).resize(ANDROID_MAX_DIMENSION, ANDROID_MAX_DIMENSION, {
    fit: 'inside',
    withoutEnlargement: true,
  });

  switch (normalizedExt) {
    case '.jpg':
    case '.jpeg':
      return await resized.jpeg({ quality: ANDROID_JPEG_QUALITY }).toBuffer();
    case '.webp':
      return await resized.webp({ quality: ANDROID_WEBP_QUALITY }).toBuffer();
    case '.png':
      return await resized
        .png({
          compressionLevel: ANDROID_PNG_COMPRESSION_LEVEL,
          adaptiveFiltering: true,
        })
        .toBuffer();
    default:
      return buffer;
  }
}

const SIZE_CAP_BYTES = 300 * 1024 * 1024;
const SOURCE_ROOTS = [
  'resources/fonts',
  'resources/video',
  'resources/images/general',
  'resources/images/inv',
  'resources/images/phone',
  'resources/images/quest',
  'resources/images/speaker',
  'resources/images/stat',
  'resources/images/trophy',
  'resources/images/wardrobe',
  'resources/images/room',
  'resources/images/mainChar',
];
const OUTPUT_DIR = '.package-assets-tmp';

// A zip must be byte-for-byte identical when a pack's content did not change, whatever the
// machine, the file mtimes or the order the file system lists a directory in. Otherwise its
// sha256 changes and the whole pack is re-uploaded under a spurious new version (see
// nextPackVersion). So every entry gets the same date and mode (instead of the source file's
// mtime and permissions) and entries are always appended in sorted order.
// 1980-01-01 is the earliest date a zip entry can carry.
export const ZIP_ENTRY_DATE = new Date(Date.UTC(1980, 0, 1));
export const ZIP_ENTRY_MODE = 0o644;

/** UTF-16 code-unit order: the same on every OS and locale (unlike readdir order or localeCompare). */
/**
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
const compareStrings = (a, b) => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

/**
 * @param {string[]} paths
 * @returns {string[]}
 */
export const sortPaths = (paths) => [...paths].sort(compareStrings);

/**
 * @param {import('node:fs').Dirent} a
 * @param {import('node:fs').Dirent} b
 * @returns {number}
 */
const byName = (a, b) => compareStrings(a.name, b.name);

/**
 * @param {string} dir
 * @returns {Promise<number>}
 */
export const dirSize = async (dir) => {
  const entries = await readdir(dir, { withFileTypes: true });
  const sizes = await Promise.all(
    entries.map(async (entry) => {
      const path = join(dir, entry.name);
      return entry.isDirectory() ? dirSize(path) : (await stat(path)).size;
    })
  );
  return sizes.reduce((total, size) => total + size, 0);
};

/**
 * @param {string} dir
 * @param {number} [capBytes]
 * @returns {Promise<Array<{dir: string, size: number, isLooseFiles?: boolean}>>}
 */
export async function findPackDirs(dir, capBytes = SIZE_CAP_BYTES) {
  const size = await dirSize(dir);
  if (size <= capBytes) return [{ dir, size }];

  const entries = (await readdir(dir, { withFileTypes: true })).sort(byName);
  const subdirs = entries.filter((e) => e.isDirectory());
  const files = entries.filter((e) => !e.isDirectory());

  if (subdirs.length === 0) {
    console.warn(
      `[package-assets] "${dir}" has no further subdirectories to split but is ${Math.round(size / 1024 / 1024)}MB — shipping as one oversized pack`
    );
    return [{ dir, size }];
  }

  // Recursively pack subdirectories
  const results = (
    await Promise.all(
      subdirs.map((subdir) => findPackDirs(join(dir, subdir.name), capBytes))
    )
  ).flat();

  // Handle loose files at the root of this directory
  if (files.length > 0) {
    const looseSizes = await Promise.all(
      files.map(async (file) => (await stat(join(dir, file.name))).size)
    );
    const looseSize = looseSizes.reduce((total, size) => total + size, 0);
    console.warn(
      `[package-assets] "${dir}" contains ${files.length} file(s) directly at root (total ${Math.round(looseSize / 1024)}KB) while also containing subdirectories — packing loose files as separate pack`
    );
    results.push({ dir, size: looseSize, isLooseFiles: true });
  }

  return results;
}

/** @param {string} p */
const toPosix = (p) => p.replaceAll('\\', '/');

/**
 * Backslashes are normalized first: on POSIX `relative()` treats them as part of a file name.
 * @param {string} packDir
 * @param {string} resourcesRoot
 */
export function packIdFor(packDir, resourcesRoot = 'resources') {
  return relative(toPosix(resourcesRoot), toPosix(packDir)).replaceAll(/[\\/]/g, '-');
}

/**
 * Opens a zip writer. `closed` settles once the file is fully written (or on the first error),
 * so await it together with `archive.finalize()`.
 * @param {string} destZipPath
 */
function openZip(destZipPath) {
  const output = createWriteStream(destZipPath);
  const archive = new ZipArchive({ zlib: { level: 9 } });
  const closed = new Promise((resolvePromise, reject) => {
    output.on('close', resolvePromise);
    output.on('error', reject);
    archive.on('error', reject);
  });
  archive.pipe(output);
  return { archive, closed };
}

/**
 * Full-quality zip of a directory (or of `filesOnly`, relative to it). Streams each file, so a
 * big pack never sits in memory.
 * @param {string} sourceDir
 * @param {string} destZipPath
 * @param {string[] | null} [filesOnly]
 */
export async function zipDirectory(sourceDir, destZipPath, filesOnly = null) {
  await mkdir(dirname(destZipPath), { recursive: true });
  const relativePaths = sortPaths(filesOnly ?? (await collectFiles(sourceDir)));
  const { archive, closed } = openZip(destZipPath);

  const feed = (async () => {
    try {
      // One file at a time, waiting for each entry to be written. `archive.file()` would
      // stat every file asynchronously and queue the entries in the order those stats
      // finish, not the order of the calls: the zip would not be reproducible. It would
      // also open thousands of files at once on a big pack.
      await relativePaths.reduce(
        (previous, relPath) => previous.then(async () => {
          const written = once(archive, 'entry');
          const source = createReadStream(join(sourceDir, relPath));
          // The archive does not relay the error of a source stream (unreadable or vanished
          // file): without this, `written` would never settle and the build would hang.
          const sourceFailed = new Promise((_, reject) => source.once('error', reject));
          sourceFailed.catch(() => { }); // only awaited through the race below
          archive.append(source, {
            name: relPath,
            date: ZIP_ENTRY_DATE,
            mode: ZIP_ENTRY_MODE,
          });
          await Promise.race([written, sourceFailed]);
        }),
        Promise.resolve()
      );
      await archive.finalize();
    } catch (err) {
      archive.abort();
      throw err;
    }
  })();
  await Promise.all([feed, closed]);
}

/**
 * @param {string} dir
 * @param {string} [baseDir]
 * @returns {Promise<string[]>}
 */
export async function collectFiles(dir, baseDir = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = join(dir, entry.name);
      return entry.isDirectory()
        ? collectFiles(entryPath, baseDir)
        : [relative(baseDir, entryPath).replaceAll('\\', '/')];
    })
  );
  return sortPaths(files.flat());
}

/**
 * @param {string} sourceDir
 * @param {string} destZipPath
 * @param {string[] | null} [filesOnly]
 * @returns {Promise<void>}
 */
export async function buildAndroidZip(sourceDir, destZipPath, filesOnly = null) {
  await mkdir(dirname(destZipPath), { recursive: true });
  const relativePaths = sortPaths(filesOnly ?? (await collectFiles(sourceDir)));
  const { archive, closed } = openZip(destZipPath);

  const feed = (async () => {
    try {
      // Sequential on purpose: entries must be appended in a fixed order for a
      // reproducible zip, and one image at a time bounds memory on big packs.
      let chain = Promise.resolve();
      for (const relPath of relativePaths) {
        chain = chain.then(async () => {
          const original = await readFile(join(sourceDir, relPath));
          let compressed;
          try {
            compressed = await compressForAndroid(
              original,
              extname(relPath)
            );
          } catch (err) {
            throw new Error(
              `[package-assets] failed to compress "${relPath}"`,
              { cause: err }
            );
          }
          archive.append(compressed, {
            name: relPath,
            date: ZIP_ENTRY_DATE,
            mode: ZIP_ENTRY_MODE,
          });
        });
      }
      await chain;
      await archive.finalize();
    } catch (err) {
      archive.abort();
      throw err;
    }
  })();
  await Promise.all([feed, closed]);
}

/**
 * Byte size of the produced zip — this, not the uncompressed source size, is
 * what the manifest's `size` field carries.
 *
 * Both consumers of `size` work in *downloaded* (compressed) bytes: the Rust
 * `download_and_extract_pack` guard requires the download to match `size`
 * exactly, and `syncAssets.js` uses `size` as the denominator of the progress
 * percentage. Publishing the uncompressed directory size instead made both
 * wrong — most visibly for a small "loose files" pack, where the zip's own
 * container overhead can alone exceed a few tiny files and spuriously trip the
 * resource-exhaustion guard on a perfectly legitimate download.
 *
 * Nothing else reads `size`: `diffPacks` keys off `id`/`version` only.
 * @param {string} zipPath
 */
async function zipFileSize(zipPath) {
  return (await stat(zipPath)).size;
}

export async function cleanupOutputDir(outputDir = OUTPUT_DIR) {
  await rm(outputDir, { recursive: true, force: true });
}

/**
 * @param {string} path
 */
async function sha256File(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

/**
 * @param {{ required?: boolean }} [options] with `required: false` (dry run) a missing
 *   configuration returns null instead of throwing.
 */
export function getR2Config({ required = true } = {}) {
  const bucket = process.env.R2_BUCKET_NAME;
  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL;
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (
    !bucket ||
    !publicBaseUrl ||
    !accountId ||
    !accessKeyId ||
    !secretAccessKey
  ) {
    if (!required) return null;
    throw new Error(
      'R2_BUCKET_NAME, R2_PUBLIC_BASE_URL, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY must be set'
    );
  }

  return { bucket, accountId, accessKeyId, secretAccessKey };
}

/**
 * @param {{ accountId: string, accessKeyId: string, secretAccessKey: string }} config
 */
export function createR2Client({ accountId, accessKeyId, secretAccessKey }) {
  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
    // Packs are uploaded as streams. By default recent SDK versions then wrap the body in an
    // aws-chunked request with a checksum trailer, which R2 may reject: only checksum when
    // the operation requires it (Cloudflare's R2 guidance for aws-sdk-js-v3).
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

/**
 * @param {S3Client} client
 * @param {string} bucket
 */
async function fetchPreviousManifest(client, bucket) {
  try {
    const response = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: 'manifest.json' })
    );
    if (!response.Body) {
      throw new Error('manifest.json response has no body');
    }
    return JSON.parse(await response.Body.transformToString());
  } catch (err) {
    // Only treat "object doesn't exist" as the first-run case; re-throw other errors
    const metadata =
      typeof err === 'object' && err !== null && '$metadata' in err
        ? err.$metadata
        : undefined;
    const statusCode =
      typeof metadata === 'object' && metadata !== null && 'httpStatusCode' in metadata
        ? metadata.httpStatusCode
        : undefined;
    const errorName =
      typeof err === 'object' && err !== null && 'name' in err ? err.name : undefined;
    if (statusCode === 404 || errorName === 'NoSuchKey') {
      console.log(
        '[package-assets] no existing manifest.json found on R2, starting fresh'
      );
      return { version: 1, packs: [] };
    }
    throw err;
  }
}

/**
 * @param {string} dir
 */
export async function looseFilesIn(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return sortPaths(entries.filter((e) => !e.isDirectory()).map((e) => e.name));
}

const PUT_ZIP_MAX_ATTEMPTS = 3;
const PUT_ZIP_RETRY_DELAY_MS = 2000;
const ERROR_BODY_PREVIEW_CHARS = 500;

/** @param {number} ms */
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

/**
 * Best-effort text of the raw response behind an SDK error. R2 normally answers with S3 XML, but
 * an HTTP-level rejection comes back as an HTML page the SDK cannot parse: its text is the only
 * clue to why. Only the status and the response body are read: never the request or credentials.
 */
/**
 * @param {unknown} err
 */
export function describeR2Error(err) {
  const error = typeof err === 'object' && err !== null
    ? /** @type {Record<string, unknown>} */ (err)
    : {};
  const metadata = typeof error.$metadata === 'object' && error.$metadata !== null
    ? /** @type {Record<string, unknown>} */ (error.$metadata)
    : {};
  const response = typeof error.$response === 'object' && error.$response !== null
    ? /** @type {Record<string, unknown>} */ (error.$response)
    : {};
  const status = [metadata.httpStatusCode, response.statusCode]
    .find((value) => typeof value === 'number' || typeof value === 'string') ?? 'unknown';
  let body = error.$responseBodyText ?? response.body;
  if (body instanceof Uint8Array) body = new TextDecoder().decode(body);
  const preview =
    typeof body === 'string' && body.length > 0
      ? body.slice(0, ERROR_BODY_PREVIEW_CHARS).replaceAll(/\s+/g, ' ')
      : '(response body not available)';
  return `HTTP ${status}: ${preview}`;
}

/**
 * Streams a pack zip to R2. A zip can be several hundred MB: reading it whole into a Buffer (as
 * `readFile` does) would hold all of it in memory, so the body is a file stream and the length
 * is given up front (S3 needs it for a stream).
 *
 * The SDK cannot replay a stream it has already read, so it never retries these uploads itself
 * ("non-retryable streaming request"): a single transient rejection used to stop the whole run.
 * Each attempt here opens a fresh stream.
 * @param {S3Client} client
 * @param {string} bucket
 * @param {string} key
 * @param {string} zipPath
 * @param {{ maxAttempts?: number, retryDelayMs?: number }} [options]
 * @returns {Promise<void>}
 */
export async function putZip(client, bucket, key, zipPath, {
  maxAttempts = PUT_ZIP_MAX_ATTEMPTS,
  retryDelayMs = PUT_ZIP_RETRY_DELAY_MS,
} = {}) {
  const { size } = await stat(zipPath);

  /** @param {number} attempt */
  async function uploadAttempt(attempt) {
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: createReadStream(zipPath),
          ContentLength: size,
          ContentType: 'application/zip',
        })
      );
    } catch (err) {
      console.warn(
        `[package-assets] upload of ${key} failed (attempt ${attempt}/${maxAttempts}) — ${describeR2Error(err)}`
      );
      if (attempt >= maxAttempts) throw err;
      await sleep(retryDelayMs * attempt);
      await uploadAttempt(attempt + 1);
    }
  }

  await uploadAttempt(1);
}

/**
 * Uploads `zipPath` to `url` unless the previous manifest already has this exact content there.
 * With `dryRun`, only says whether it would.
 * @param {S3Client | null} client
 * @param {string | undefined} bucket
 * @param {{ url: string, zipPath: string, id: string, previous?: { sha256?: string, url?: string } | null, sha256: string, logMessage: string, dryRun?: boolean }} options
 * @returns {Promise<boolean>} true when the zip was uploaded (or would be)
 */
export async function uploadPackIfChanged(client, bucket, { url, zipPath, id, previous, sha256, logMessage, dryRun = false }) {
  if (!dryRun && (!client || !bucket)) {
    throw new Error('[package-assets] R2 client and bucket are required to upload packs');
  }

  // previous.url !== url catches the case where THIS tier's content is
  // unchanged but the shared `version` still bumped because the OTHER
  // tier's sha256 changed (see nextPackVersion) — the manifest is about to
  // advertise a new versioned URL that nothing has uploaded to yet unless
  // we upload here too, even though sha256 alone looks "unchanged".
  if (previous?.sha256 !== sha256 || previous.url !== url) {
    console.log(
      dryRun
        ? logMessage.replace('[package-assets] uploading', '[package-assets] [dry-run] would upload')
        : logMessage
    );
    if (!dryRun) {
      if (!client || !bucket) {
        throw new Error('[package-assets] R2 client and bucket are required to upload packs');
      }
      await putZip(client, bucket, url, zipPath);
    }
    return true;
  }
  console.log(`[package-assets] ${id} unchanged, skipping upload`);
  return false;
}

// Corrected version-bump rule: bumps when either the default zip's sha256 or
// the android-quality zip's sha256 changed, not just the default one. Used by
// buildPack, which passes both tiers' sha256.
/**
 * @param {{ sha256?: string, android?: { sha256?: string }, version?: number } | null | undefined} previous
 * @param {string} sha256
 * @param {string} androidSha256
 * @returns {number}
 */
export function nextPackVersion(previous, sha256, androidSha256) {
  const unchanged =
    previous?.sha256 === sha256 &&
    previous?.android?.sha256 === androidSha256;
  return unchanged ? (previous?.version ?? 0) : (previous?.version ?? 0) + 1;
}

export const newStats = () => ({ zipsUploaded: 0, bytesUploaded: 0, packs: 0 });

// Handles both a full pack directory and a "loose files" pack; the two only
// differ in which files get zipped and how the upload log line is worded.
// Builds and uploads both a full-quality zip and a compressed android-quality
// zip per pack. Only zips go to R2: no unzipped copy of the files is published.
//
// `ctx`: { client, bucket, dryRun, only, outputDir, resourcesRoot, stats } — only `client` and
// `bucket` are needed for a real run (unused in a dry run).
/**
 * @param {{
 *   client: S3Client | null,
 *   bucket?: string,
 *   dryRun?: boolean,
 *   only?: string | null,
 *   outputDir?: string,
 *   resourcesRoot?: string,
 *   stats?: { zipsUploaded: number, bytesUploaded: number, packs: number },
 * }} ctx
 * @param {{ dir: string, size: number, isLooseFiles?: boolean }} packEntry
 * @param {Record<string, { sha256?: string, version?: number, android?: { sha256?: string, url?: string }, url?: string }>} previousById
 * @returns {Promise<object | null>}
 */
export async function buildPack(ctx, packEntry, previousById) {
  const {
    client,
    bucket,
    dryRun = false,
    only = null,
    outputDir = OUTPUT_DIR,
    resourcesRoot = 'resources',
    stats = newStats(),
  } = ctx;
  const { dir, size, isLooseFiles } = packEntry;
  let id = packIdFor(dir, resourcesRoot);
  const packPath = relative(resourcesRoot, dir).replaceAll('\\', '/');

  let filesOnly = null;
  if (isLooseFiles) {
    id = `${id}-loose`;
    filesOnly = await looseFilesIn(dir);
    if (filesOnly.length === 0) return null; // No files to pack after all
  }
  if (only && !id.includes(only)) return null;

  const zipPath = join(outputDir, `${id}.zip`);
  await zipDirectory(dir, zipPath, filesOnly);
  const sha256 = await sha256File(zipPath);
  const zipSize = await zipFileSize(zipPath);

  const androidZipPath = join(outputDir, `${id}-android.zip`);
  await buildAndroidZip(dir, androidZipPath, filesOnly);
  const androidSha256 = await sha256File(androidZipPath);
  const androidZipSize = await zipFileSize(androidZipPath);

  const previous = previousById[id];
  const version = nextPackVersion(previous, sha256, androidSha256);
  const url = `packs/${id}-v${version}.zip`;
  const androidUrl = `packs/${id}-android-v${version}.zip`;

  const logMessage = isLooseFiles
    ? `[package-assets] uploading ${url} (${Math.round(zipSize / 1024)}KB zipped, ${Math.round(size / 1024)}KB of loose files)`
    : `[package-assets] uploading ${url} (${Math.round(zipSize / 1024 / 1024)}MB zipped, ${Math.round(size / 1024 / 1024)}MB unzipped)`;
  const androidLogMessage = `[package-assets] uploading ${androidUrl} (${Math.round(androidZipSize / 1024)}KB zipped, android variant)`;

  const uploaded = await uploadPackIfChanged(client, bucket, { url, zipPath, id, previous, sha256, logMessage, dryRun });
  const androidUploaded = await uploadPackIfChanged(client, bucket, {
    url: androidUrl,
    zipPath: androidZipPath,
    id: `${id}-android`,
    previous: previous?.android,
    sha256: androidSha256,
    logMessage: androidLogMessage,
    dryRun,
  });

  stats.packs += 1;
  if (uploaded) {
    stats.zipsUploaded += 1;
    stats.bytesUploaded += zipSize;
  }
  if (androidUploaded) {
    stats.zipsUploaded += 1;
    stats.bytesUploaded += androidZipSize;
  }

  return {
    id,
    path: packPath,
    version,
    url,
    sha256,
    size: zipSize,
    // Only the loose-files packs carry the flag: their directory also holds
    // the directories of other packs, which the client must not replace.
    ...(isLooseFiles && { loose: true }),
    android: { url: androidUrl, sha256: androidSha256, size: androidZipSize },
  };
}

/**
 * @param {string[]} argv
 * @returns {{ dryRun: boolean, only: string | null }}
 */
export function parseArgs(argv) {
  /** @type {{ dryRun: boolean, only: string | null }} */
  const options = { dryRun: false, only: null };
  for (const arg of argv) {
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg.startsWith('--only=')) {
      options.only = arg.slice('--only='.length);
    } else {
      throw new Error(
        `unknown argument "${arg}" (usage: package-assets.js [--dry-run] [--only=<text in the pack id>])`
      );
    }
  }
  if (options.only?.length === 0) throw new Error('--only needs a value');
  if (options.only && !options.dryRun) {
    // A filtered run would publish a manifest that only lists some packs.
    throw new Error('--only builds a partial manifest: it is only allowed together with --dry-run');
  }
  return options;
}

// `sourceRoots`, `outputDir` and `resourcesRoot` default to the repo's real layout; they exist so
// the tests can run the whole flow on a temporary folder.
/**
 * @param {{
 *   dryRun?: boolean,
 *   only?: string | null,
 *   sourceRoots?: string[],
 *   outputDir?: string,
 *   resourcesRoot?: string,
 * }} [options]
 */
export async function main({
  dryRun = false,
  only = null,
  sourceRoots = SOURCE_ROOTS,
  outputDir = OUTPUT_DIR,
  resourcesRoot = 'resources',
} = {}) {
  // A dry run uploads nothing, but still reads the published manifest (when credentials are
  // available) so that versions and "would upload / unchanged" match what a real run does.
  const r2 = getR2Config({ required: !dryRun });
  const client = r2 ? createR2Client(r2) : null;

  /** @type {{ version: number, packs: Array<{ id: string, sha256?: string, version?: number, android?: { sha256?: string, url?: string }, url?: string }> }} */
  let previousManifest = { version: 1, packs: [] };
  if (r2 && client) {
    previousManifest = await fetchPreviousManifest(client, r2.bucket);
  } else {
    console.log('[package-assets] [dry-run] no R2 credentials: assuming nothing is published yet');
  }
  const previousById = Object.fromEntries(
    previousManifest.packs.map((p) => [p.id, p])
  );

  // Packs are built one at a time on purpose: each one holds a zip (and its
  // android variant) on disk, and manifest order must stay deterministic.
  const stats = newStats();
  const ctx = { client, bucket: r2?.bucket, dryRun, only, outputDir, resourcesRoot, stats };
  const packEntries = (
    await Promise.all(sourceRoots.map((root) => findPackDirs(root)))
  ).flat();
  /** @type {Awaited<ReturnType<typeof buildPack>>[]} */
  const packs = [];
  for (const packEntry of packEntries) {
    const pack = await buildPack(ctx, packEntry, previousById); // NOSONAR
    if (pack) {
      packs.push(pack);
    }
  }

  if (dryRun) {
    console.log(
      `[package-assets] [dry-run] ${packs.length} pack(s) built, ${stats.zipsUploaded} zip(s) (${Math.round(stats.bytesUploaded / 1024 / 1024)}MB) would be uploaded; nothing was sent and manifest.json was NOT published`
    );
    return;
  }

  if (!r2 || !client) {
    throw new Error('[package-assets] R2 client and bucket are required to publish the manifest');
  }

  const manifest = { version: previousManifest.version + 1, packs };
  await client.send(
    new PutObjectCommand({
      Bucket: r2.bucket,
      Key: 'manifest.json',
      Body: JSON.stringify(manifest, null, 2),
      ContentType: 'application/json',
    })
  );
  console.log(
    `[package-assets] published manifest.json with ${packs.length} packs`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await main(parseArgs(process.argv.slice(2)));
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    try {
      await cleanupOutputDir();
    } catch (cleanupError) {
      console.error('[package-assets] failed to remove temporary output:', cleanupError);
      process.exitCode = 1;
    }
  }
}
