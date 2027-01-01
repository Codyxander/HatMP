// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

// Writes (or completes) latest.json, the updater manifest, for one platform.
//
//   node scripts/updater-manifest.js --platform linux-x86_64 --file <bundle> --out <latest.json>
//        [--notes <text>] [--merge <other latest.json>]...
//
// <bundle> is the signed installer (`.exe`, `.AppImage`); its `.sig` file must sit next to it.
// The download URL points at the asset of this version's GitHub release. When --out already holds
// the same version, its other platforms are kept; --merge adds the platforms of manifests built on
// another machine (Windows and Linux builds cannot run on the same one).
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const USAGE =
  'Usage : --platform <target> --file <installer> --out <latest.json> [--notes <text>] [--merge <latest.json>]';

/**
 * Canonical form of a path given on the command line, which must stay inside the working directory
 * (the repository root): an agent-supplied `../../..` or absolute path cannot read or overwrite other files.
 * A file that does not exist yet (the `--out` manifest) is checked through its parent directory.
 * @param {string} path
 * @returns {string}
 * @throws {Error} when the path leaves the working directory
 */
export function safePath(path) {
  const baseDir = realpathSync(process.cwd());
  const resolved = resolve(baseDir, path);
  let canonical;
  try {
    canonical = realpathSync(resolved);
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') throw err;
    canonical = join(realpathSync(dirname(resolved)), basename(resolved));
  }
  if (canonical !== baseDir && !canonical.startsWith(baseDir + sep)) {
    throw new Error(`Path outside the working directory : ${path}`);
  }
  return canonical;
}

/** @param {string} path @returns {any} */
const readJson = (path) => JSON.parse(readFileSync(safePath(path), 'utf8'));

/** Assignment to these keys mutates the prototype (or shadowing property) instead of adding data. */
const UNSAFE_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * @param {string[]} argv
 * @returns {{ platform: string, file: string, out: string, notes: string, merge: string[] }}
 * @throws {Error} when --platform, --file or --out is missing, or an option is unknown
 */
export function parseCliArgs(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      platform: { type: 'string' },
      file: { type: 'string' },
      out: { type: 'string' },
      notes: { type: 'string', default: '' },
      merge: { type: 'string', multiple: true, default: [] },
    },
  });
  const { platform, file, out } = values;
  if (!platform || !file || !out) throw new Error(USAGE);
  return { platform, file, out, notes: values.notes ?? '', merge: values.merge ?? [] };
}

/**
 * Base URL of the assets of this version's GitHub release, derived from the updater endpoint
 * (`.../releases/latest/download/latest.json`).
 * @param {string} endpoint
 * @param {string} version
 * @returns {string}
 */
export function releaseBaseUrl(endpoint, version) {
  const base = endpoint.replace(/\/releases\/latest\/download\/[^/]+$/, `/releases/download/v${version}`);
  if (base === endpoint) throw new Error(`Unexpected updater endpoint : ${endpoint}`);
  return base;
}

/** UTF-16 code-unit order: the same on every machine (unlike localeCompare), so the file is stable. */
/** @param {[string, unknown]} x @param {[string, unknown]} y */
const byKey = ([a], [b]) => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

/**
 * @param {{
 *   version: string,
 *   notes: string,
 *   platforms: Record<string, { signature: string, url: string }>,
 *   now?: Date,
 * }} input
 */
export function buildManifest({ version, notes, platforms, now = new Date() }) {
  return {
    version,
    notes,
    pub_date: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    platforms: Object.fromEntries(Object.entries(platforms).sort(byKey)),
  };
}

/**
 * Builds the manifest and writes it to `options.out`.
 * @param {ReturnType<typeof parseCliArgs> & { confPath?: string, now?: Date }} options
 * @returns {ReturnType<typeof buildManifest>}
 */
export function generateManifest({ platform, file, out, notes, merge, confPath = 'src-tauri/tauri.conf.json', now }) {
  const conf = readJson(confPath);
  const { version } = conf;
  const releaseBase = releaseBaseUrl(conf.plugins.updater.endpoints[0], version);

  /** @type {Record<string, { signature: string, url: string }>} */
  const platforms = {};

  /** @param {string} path */
  const keepPlatforms = (path) => {
    const manifest = readJson(path);
    if (manifest.version !== version || typeof manifest.platforms !== 'object' || manifest.platforms === null) {
      return;
    }
    // The merged manifest comes from JSON.parse of an untrusted file: copy key by key, skipping the
    // prototype-polluting keys that `Object.assign` would happily apply.
    for (const key of Object.keys(manifest.platforms)) {
      if (UNSAFE_PROTO_KEYS.has(key)) continue;
      platforms[key] = manifest.platforms[key];
    }
  };

  try {
    keepPlatforms(out);
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') throw err;
  }
  for (const path of merge) keepPlatforms(path);

  platforms[platform] = {
    signature: readFileSync(safePath(`${file}.sig`), 'utf8').trim(),
    url: `${releaseBase}/${basename(file)}`,
  };

  const manifest = buildManifest({ version, notes, platforms, now });
  writeFileSync(safePath(out), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

/**
 * @param {string[]} [argv]
 * @param {{ confPath?: string, now?: Date, log?: (message: string) => void }} [options]
 */
export function main(argv = process.argv.slice(2), { confPath, now, log = console.log } = {}) {
  const options = parseCliArgs(argv);
  const manifest = generateManifest({ ...options, confPath, now });
  log(`latest.json generated:${options.out} (${Object.keys(manifest.platforms).join(', ')})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
