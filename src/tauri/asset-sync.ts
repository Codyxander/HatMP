// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/asset-sync
 * @description Thin wrapper around the app's custom Rust asset-sync commands.
 * Provides typed error boundaries for downloading/extracting R2 packs and
 * checking available disk space before doing so.
 */
import { tauriInvoke } from './core.ts';
import { eventListen } from './event.ts';

export class AssetSyncError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'AssetSyncError';
  }
}

/**
 * Downloads a pack zip, verifies its SHA-256, and extracts it into `destDir`.
 * `expectedSize` is the manifest's known pack byte size — the Rust side uses
 * it server-side (2x cap) as a resource-exhaustion guard against a
 * misbehaving/malicious server sending far more data than promised.
 * `onProgress`, if given, is called with `{ bytesDownloaded }` as the download
 * streams — the caller combines it with `expectedSize` for a percentage,
 * since the Rust side does not emit a total itself.
 *
 * @param url - Pack URL (must resolve under the app's configured R2 host)
 * @param destDir - Destination directory (must resolve inside the app's assets dir)
 * @param expectedSha256 - Expected SHA-256 hex digest of the downloaded zip
 * @param expectedSize - Expected pack size in bytes, from the manifest
 * @param onProgress - Called on each progress event
 * @param loose - The pack is the "loose files" pack of a directory that also holds other packs: its files are merged into `destDir` instead of replacing it
 * @throws {AssetSyncError} If the download, verification, or extraction fails
 */
export async function downloadAndExtractPack(url: string, destDir: string, expectedSha256: string, expectedSize: number, onProgress?: (payload: {bytesDownloaded: number}) => void, loose: boolean = false): Promise<void> {
  let unlisten: (() => void) | undefined;
  if (onProgress) {
    unlisten = await eventListen('asset-sync://pack-progress', (event) =>
      onProgress(event.payload as { bytesDownloaded: number })
    );
  }
  try {
    await tauriInvoke('download_and_extract_pack', {
      url,
      destDir,
      expectedSha256,
      expectedSize,
      loose,
    });
  } catch (err) {
    throw new AssetSyncError(
      `downloadAndExtractPack: failed for "${url}"`,
      err
    );
  } finally {
    if (unlisten) unlisten();
  }
}

/**
 * Returns the number of bytes free on the disk containing `path`.
 *
 * @param path
 * @throws {AssetSyncError} If the check fails
 */
export async function availableDiskSpace(path: string): Promise<number> {
  try {
    return await tauriInvoke('available_disk_space', { path });
  } catch (err) {
    throw new AssetSyncError(
      `availableDiskSpace: failed for "${path}"`,
      err
    );
  }
}
