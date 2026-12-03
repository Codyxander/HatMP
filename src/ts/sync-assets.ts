// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { errMessage } from './err-message.ts';
import {
  fetchRemoteManifest,
  readLocalState,
  writeLocalState,
  diffPacks,
  getAssetsDir,
  getAssetsBaseUrl,
  resolvePackDescriptor,
  type LocalState,
} from './manifestIO.ts';
import {
  downloadAndExtractPack,
  availableDiskSpace,
} from '@tauri/asset-sync';
import { keepScreenOn, keepScreenOff } from '@tauri/keep-screen-on';
import { pathJoin } from '@tauri/path';
import { logWarn } from '@tauri/log';
import { osPlatform } from '@tauri/os';

export class SyncAssetsError extends Error {
  declare cause: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'SyncAssetsError';
  }
}

const RETRY_DELAYS_MS = [2000, 4000, 8000];
const DISK_SPACE_SAFETY_FACTOR = 1.2;
const HTTP_CLIENT_ERROR_MIN = 400;
const HTTP_SERVER_ERROR_MIN = 500;

export interface SyncProgress {
  completedBytes: number;
  totalBytes: number;
}

export interface SyncOptions {
  onProgress?: (progress: SyncProgress) => void;
  onStart?: () => void;
}

function sleep(ms: number | undefined): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** `err` followed by each error in its `cause` chain. */
function causeChain(err: unknown): unknown[] {
  return err === undefined || err === null
    ? []
    : [err, ...causeChain(err instanceof Error ? err.cause : undefined)];
}

// Fragments of Rust-side (asset_sync.rs) and manifest-config error messages
// that are deterministic on the same inputs — url/destDir/expectedSize never
// change between retries of the same pack, so these fail identically on every
// attempt. Retrying them only wastes the full 2s/4s/8s backoff before the
// real error reaches the user.
const NON_RETRYABLE_ERROR_FRAGMENTS = [
  'invalid expected pack size',
  'url is not an allowed R2 host',
  "dest_dir must be inside the app's assets directory",
  "dest_dir must not contain '..' components",
  'VITE_ASSETS_BASE_URL is not configured',
];

/**
 * Walks an error's `cause` chain (this project's `*Error` classes nest the
 * original error as `cause`) looking for a known non-retryable message.
 */
function isNonRetryable(err: unknown): boolean {
  return causeChain(err).some((current) => {
    const message = errMessage(current);
    return NON_RETRYABLE_ERROR_FRAGMENTS.some((f) => message.includes(f));
  });
}

/**
 * True when the server (or a CDN rule in front of it) answered the manifest
 * request with a 4xx, or the app is misconfigured: retrying later will not fix
 * it, so it must surface instead of passing for "offline". A 403 from a
 * Cloudflare challenge hid a blocked CDN this way. 5xx and network failures
 * stay tolerated.
 */
function isManifestRefused(err: unknown): boolean {
  if (isNonRetryable(err)) return true;
  return causeChain(err).some((current) => {
    const status: unknown =
      typeof current === 'object' ? Object.getOwnPropertyDescriptor(current, 'status')?.value : undefined;
    return typeof status === 'number' && status >= HTTP_CLIENT_ERROR_MIN && status < HTTP_SERVER_ERROR_MIN;
  });
}

async function withRetry<T>(fn: () => Promise<T>, description: string): Promise<T> {
  let lastError: unknown;
  let attempts = 0;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    attempts++;
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (isNonRetryable(err) || attempt >= RETRY_DELAYS_MS.length) break;
      // Backoff between attempts is sequential by design.
      await sleep(RETRY_DELAYS_MS.at(attempt)); // NOSONAR
    }
  }
  throw new SyncAssetsError(
    `syncAssets: ${description} failed after ${attempts} attempt${attempts === 1 ? '' : 's'}`,
    lastError
  );
}

/**
 * True when $APPLOCALDATA/assets already holds a usable install: at least
 * one R2 pack is recorded as installed. Used to decide whether an
 * unreachable manifest is fatal or merely means "play offline with what's
 * on disk".
 */
function hasUsableLocalInstall(state: LocalState): boolean {
  return Object.keys(state.packs).length > 0;
}

/**
 * Ensures $APPLOCALDATA/assets holds every asset pack the app needs, at its
 * latest published version — all packs are R2-managed uniformly, there is no
 * bundled/local distinction any more. Safe to call again after a failure —
 * already-installed packs are not re-downloaded.
 *
 * Packs are downloaded strictly one at a time (no parallelism), each with up
 * to 3 retries (2s/4s/8s backoff) before giving up with a SyncAssetsError.
 *
 * Offline-tolerant: if the manifest cannot be reached (network failure or 5xx)
 * but the local install is already usable, this resolves successfully so the
 * app still starts, instead of blocking a fully-provisioned install behind a
 * network round-trip it does not need. A 4xx answer or a missing base URL is
 * not "offline" and is always thrown.
 *
 * `onStart` is invoked at most once, and only once there is actual work to
 * do (at least one pending pack) — callers use it to reveal the blocking
 * sync overlay, which must not flash on a launch where nothing is pending.
 *
 * @throws {SyncAssetsError}
 */
export async function syncAssets({ onProgress, onStart }: SyncOptions = {}): Promise<void> {
  const state = await readLocalState();

  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    onStart?.();
  };

  let manifest: Awaited<ReturnType<typeof fetchRemoteManifest>>;
  try {
    manifest = await withRetry(
      () => fetchRemoteManifest(),
      'fetching manifest'
    );
  } catch (err) {
    // No manifest means no way to know what is pending — but that is only
    // fatal when there is nothing usable installed yet. With a provisioned
    // install, an offline launch must proceed with what is on disk rather
    // than stranding the user on an unrecoverable error screen.
    if (!hasUsableLocalInstall(state) || isManifestRefused(err)) throw err;
    try {
      await logWarn(
        `syncAssets: manifest unreachable, continuing with the local install: ${errMessage(err)}`
      );
    } catch {
      /* ignore logging failures */
    }
    return;
  }

  const pendingPacks = diffPacks(manifest, state);

  if (pendingPacks.length === 0) return;

  start();

  // A download can take minutes: keep the phone from sleeping (and the download from being
  // suspended) until it is over, whatever the outcome. Both calls are best-effort, never throw.
  await keepScreenOn();
  try {
    const platform = osPlatform();
    const totalBytes = pendingPacks.reduce(
      (sum, pack) => sum + resolvePackDescriptor(pack, platform).size,
      0
    );
    const assetsDir = await getAssetsDir();
    const freeSpace = await availableDiskSpace(assetsDir);
    if (freeSpace < totalBytes * DISK_SPACE_SAFETY_FACTOR) {
      throw new SyncAssetsError(
        `syncAssets: insufficient disk space (need ~${Math.ceil(totalBytes * DISK_SPACE_SAFETY_FACTOR)} bytes, have ${freeSpace} bytes)`
      );
    }

    // Packs are processed strictly one at a time (see the doc above): bounded
    // disk/network use, and `completedBytes` must advance in order for progress.
    let completedBytes = 0;
    for (const pack of pendingPacks) {
      const { url, sha256, size } = resolvePackDescriptor(pack, platform);
      const destDir = await pathJoin(assetsDir, pack.path); // NOSONAR
      const packUrl = `${getAssetsBaseUrl()}/${url}`;
      await withRetry( // NOSONAR
        () =>
          downloadAndExtractPack(
            packUrl,
            destDir,
            sha256,
            size,
            (progress) => {
              onProgress?.({
                completedBytes:
                  completedBytes + progress.bytesDownloaded,
                totalBytes,
              });
            },
            pack.loose === true
          ),
        `downloading pack "${pack.id}"`
      );
      completedBytes += size;
      state.packs[pack.id] = {
        version: pack.version,
        sha256,
        installedAt: new Date().toISOString(),
      };
      await writeLocalState(state); // NOSONAR
      onProgress?.({ completedBytes, totalBytes });
    }
  } finally {
    await keepScreenOff();
  }
}
