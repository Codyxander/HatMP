// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

// Copies the installers Tauri built under the names the download portal links to (website/site.js).
//
//   node scripts/release-rename.js
//
// Tauri names its bundles after the product and the version (`hatmp_0.1.0_x64-setup.exe`) and Gradle
// gives the APK a generic name (`app-universal-release.apk`), while the portal links to fixed names
// that must stay the same from one release to the next. The originals are left untouched; the copies
// (and their `.sig` files, which the updater needs) go to `release/`, ready to attach to the GitHub
// release. Run it before `pnpm run updater:manifest`, which writes the file name into `latest.json`.
//
// Each platform is built on its own machine: only the bundles found are copied, the others are reported.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DOWNLOADS } from '../website/site.js';
import { safePath } from './updater-manifest.js';

export const DEFAULT_OUT_DIR = 'release';
export const DEFAULT_BUNDLE_DIR = 'src-tauri/target/release/bundle';
export const DEFAULT_APK_DIR = 'src-tauri/gen/android/app/build/outputs/apk/universal/release';

/**
 * The file name the portal expects for an extension (`.exe`, `.AppImage`...).
 * @param {string} extension
 * @returns {string}
 * @throws {Error} when the portal has no link ending with this extension
 */
export function portalName(extension) {
  const found = Object.values(DOWNLOADS)
    .flat()
    .find(({ file }) => file.endsWith(extension));
  if (!found) throw new Error(`The download portal has no ${extension} file`);
  return found.file;
}

/**
 * Where each installer is built, and what it must be called.
 * @param {{ bundleDir?: string, apkDir?: string }} [dirs]
 * @returns {{ dir: string, suffix: string, versioned: boolean, target: string }[]}
 */
export function releaseTargets({ bundleDir = DEFAULT_BUNDLE_DIR, apkDir = DEFAULT_APK_DIR } = {}) {
  return [
    { dir: `${bundleDir}/nsis`, suffix: '-setup.exe', versioned: true, target: portalName('.exe') },
    { dir: `${bundleDir}/appimage`, suffix: '.AppImage', versioned: true, target: portalName('.AppImage') },
    { dir: `${bundleDir}/deb`, suffix: '.deb', versioned: true, target: portalName('.deb') },
    { dir: `${bundleDir}/rpm`, suffix: '.rpm', versioned: true, target: portalName('.rpm') },
    { dir: apkDir, suffix: '.apk', versioned: false, target: portalName('.apk') },
  ];
}

/**
 * Picks the one installer of a folder, among its file names.
 * A folder keeps the bundles of older versions, so names of a bundle that carries a version must
 * contain the one being released; the APK name carries none.
 * @param {string[]} names
 * @param {{ suffix: string, versioned: boolean }} target
 * @param {string} version
 * @returns {string | null} the file name, or null when there is none
 * @throws {Error} when several files match: it is not guessed which one is meant
 */
export function selectBundle(names, { suffix, versioned }, version) {
  const matches = names.filter((name) => name.endsWith(suffix) && (!versioned || name.includes(version)));
  if (matches.length > 1) throw new Error(`Several files for ${suffix} (${version}): ${matches.join(', ')}`);
  return matches[0] ?? null;
}

/**
 * A bundle folder that does not exist (the platform was not built here) is not an error, whereas one
 * outside the working directory is.
 * @param {string} dir
 * @returns {string | null}
 */
function existingDir(dir) {
  try {
    return safePath(dir);
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * @param {{ version: string, outDir?: string, bundleDir?: string, apkDir?: string }} options
 * @returns {{ copied: { from: string, to: string, signed: boolean }[], missing: string[] }}
 */
export function renameRelease({ version, outDir = DEFAULT_OUT_DIR, bundleDir, apkDir }) {
  const out = safePath(outDir);
  /** @type {{ from: string, to: string, signed: boolean }[]} */
  const copied = [];
  /** @type {string[]} */
  const missing = [];

  for (const target of releaseTargets({ bundleDir, apkDir })) {
    const dir = existingDir(target.dir);
    const name = dir && existsSync(dir) ? selectBundle(readdirSync(dir), target, version) : null;
    if (!name) {
      missing.push(target.target);
      continue;
    }
    mkdirSync(out, { recursive: true });
    const source = join(/** @type {string} */ (dir), name);
    const destination = join(out, target.target);
    copyFileSync(source, destination);
    const signed = existsSync(`${source}.sig`);
    if (signed) copyFileSync(`${source}.sig`, `${destination}.sig`);
    copied.push({ from: name, to: target.target, signed });
  }
  return { copied, missing };
}

/**
 * @param {string} [confPath]
 * @returns {string}
 */
function readVersion(confPath = 'src-tauri/tauri.conf.json') {
  return JSON.parse(readFileSync(safePath(confPath), 'utf8')).version;
}

/**
 * @param {{ confPath?: string, log?: (message: string) => void, options?: Partial<Parameters<typeof renameRelease>[0]> }} [config]
 * @returns {ReturnType<typeof renameRelease>}
 * @throws {Error} when no installer was found at all
 */
export function main({ confPath, log = console.log, options = {} } = {}) {
  const version = readVersion(confPath);
  const result = renameRelease({ version, ...options });
  for (const { from, to, signed } of result.copied) {
    log(`${from}  ->  ${to}${signed ? ' (+ .sig)' : ''}`);
  }
  for (const name of result.missing) log(`not found, skipped: ${name}`);
  if (result.copied.length === 0) throw new Error(`No installer of version ${version} found: build the app first`);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
