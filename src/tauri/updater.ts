// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/updater
 * @description Thin wrapper around `@tauri-apps/plugin-updater`.
 * Routes update checks and installs through a typed error boundary so business
 * logic never catches raw Tauri internals.
 *
 * The updater is desktop-only: outside Tauri (plain browser tab) and on Android
 * (updates ship as a new `.apk`) `updaterCheck` resolves to `null`, as if no
 * update were available.
 *
 * On Windows the installer exits the app once launched, so there is nothing to
 * relaunch after `updaterDownloadAndInstall` resolves.
 */
import { isTauri } from '@tauri-apps/api/core';
import { check, type CheckOptions, type DownloadOptions, type Update } from '@tauri-apps/plugin-updater';

export type { Update };

export interface UpdaterProgress {
  bytesDownloaded: number;
  contentLength?: number;
}

/**
 * Typed error thrown by any `tauri/updater` wrapper function.
 * The original Tauri error is preserved on the `cause` property.
 */
export class UpdaterError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'UpdaterError';
  }
}

/**
 * @returns `true` when the updater plugin is available on this platform
 */
function isUpdaterSupported(): boolean {
  return isTauri() && !/android/i.test(navigator.userAgent);
}

/**
 * Checks the configured endpoints (`plugins.updater` in `tauri.conf.json`) for
 * a new release.
 *
 * The returned `Update` holds a resource on the Rust side: install it with
 * `updaterDownloadAndInstall`, or release it with `updaterClose` if the user
 * declines.
 *
 * @param options - Headers, timeout, proxy and target of the check request
 * @returns The available update, or `null` if the app is up to date
 *   (or the updater is unsupported on this platform)
 * @throws {UpdaterError} If the check fails (network error, invalid manifest or signature…)
 *
 * @example
 * const update = await updaterCheck()
 * if (update) console.log(`${update.currentVersion} → ${update.version}`)
 */
export async function updaterCheck(options?: CheckOptions): Promise<Update|null> {
  if (!isUpdaterSupported()) return null;
  try {
    return await check(options);
  } catch (err) {
    throw new UpdaterError('updaterCheck: failed', err);
  }
}

/**
 * Downloads the update package, verifies its signature and installs it.
 *
 * `onProgress`, if given, is called with the cumulative `bytesDownloaded` as the
 * download streams. `contentLength` is only present when the server sent it —
 * the caller combines both for a percentage.
 *
 * @param update - Update returned by `updaterCheck`
 * @param onProgress - Called on each downloaded chunk
 * @param options - Download and install options
 * @throws {UpdaterError} If the download, signature verification or install fails
 */
export async function updaterDownloadAndInstall(update: Update, onProgress?: (progress: UpdaterProgress) => void, options?: DownloadOptions & {restartAfterInstall?: boolean}): Promise<void> {
  let bytesDownloaded = 0;
  let contentLength: number | undefined;
  try {
    await update.downloadAndInstall((event) => {
      if (event.event === 'Started') {
        contentLength = event.data.contentLength;
      } else if (event.event === 'Progress') {
        bytesDownloaded += event.data.chunkLength;
        onProgress?.({ bytesDownloaded, contentLength });
      }
    }, options);
  } catch (err) {
    throw new UpdaterError(
      `updaterDownloadAndInstall: failed for version "${update.version}"`,
      err
    );
  }
}

/**
 * Releases the update resource (and any downloaded bytes) held by the backend.
 * Call it when the user declines an update returned by `updaterCheck`.
 *
 * @param update - Update returned by `updaterCheck`
 * @throws {UpdaterError} If the resource cannot be released
 */
export async function updaterClose(update: Update): Promise<void> {
  try {
    await update.close();
  } catch (err) {
    throw new UpdaterError('updaterClose: failed', err);
  }
}
