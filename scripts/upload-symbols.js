// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

// Uploads the Rust debug symbols of a release build to Sentry, so native stack traces are readable.
//
//   node scripts/upload-symbols.js [target triple]
//
// Desktop: run by Tauri between the compilation and the bundling (`beforeBundleCommand` of
// src-tauri/tauri.conf.json). Android: run by `pnpm tauri:android:build` with the target triple, on the
// library Cargo built (Gradle packs a stripped copy of it in the APK).
//
// The upload uses SENTRY_AUTH_TOKEN (environment or .env.sentry-build-plugin), or the login of the
// Sentry CLI. Like the source map upload, a failure only prints a warning: it never fails the build.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const SENTRY_CLI = resolve(ROOT, 'node_modules/@sentry/cli/dist/bin.cjs');
export const SENTRY_TARGET = 'codyxander/hatmp';

/**
 * Files that hold the debug symbols of a build, relative to the project root.
 * @param {{ platform: string, triple?: string }} build `platform` is a `process.platform` value
 * @returns {string[]}
 */
export function symbolFiles({ platform, triple = '' }) {
  if (triple.includes('android')) return [`src-tauri/target/${triple}/release/libapp_lib.so`];
  const dir = 'src-tauri/target/release';
  // Windows keeps the symbols in a separate .pdb; the .exe adds the unwind information.
  return platform === 'win32' ? [`${dir}/hatmp.exe`, `${dir}/hatmp.pdb`] : [`${dir}/hatmp`];
}

/**
 * @param {{ triple?: string, platform?: string, run?: (command: string, args: string[]) => number | null, warn?: (message: string) => void }} [options]
 * @returns {boolean} true when the symbols were uploaded
 */
export function main({
  triple = process.argv[2] ?? '',
  platform = process.platform,
  run = (command, args) => spawnSync(command, args, { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] }).status,
  warn = console.warn,
} = {}) {
  const files = symbolFiles({ platform, triple });
  const missing = files.filter((file) => !existsSync(resolve(ROOT, file)));
  if (missing.length > 0) {
    warn(`Sentry: debug symbols not uploaded, file not found: ${missing.join(', ')}`);
    return false;
  }

  const uploaded = run(process.execPath, [SENTRY_CLI, 'debug-files', 'upload', SENTRY_TARGET, ...files]) === 0;
  if (!uploaded) warn('Sentry: debug symbols not uploaded, native stack traces of this build will not be readable');

  // Linux embeds the symbols in the executable: drop them so the packages stay small. The build ID that
  // Sentry matches on is kept.
  if (platform === 'linux' && !triple && run('strip', ['--strip-debug', ...files]) !== 0) {
    warn('Could not strip the debug symbols: the Linux packages will be larger');
  }
  return uploaded;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  dotenv.config({ path: resolve(ROOT, '.env.sentry-build-plugin'), quiet: true });
  main();
}
