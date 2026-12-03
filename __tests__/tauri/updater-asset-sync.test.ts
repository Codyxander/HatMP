// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { describe, expect, it, vi } from 'vitest';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { check, type DownloadEvent, type Update } from '@tauri-apps/plugin-updater';
import { AssetSyncError, availableDiskSpace, downloadAndExtractPack } from '../../src/tauri/asset-sync.ts';
import {
  UpdaterError,
  updaterCheck,
  updaterClose,
  updaterDownloadAndInstall,
  type UpdaterProgress,
} from '../../src/tauri/updater.ts';

vi.mock('@tauri-apps/plugin-updater', () => ({ check: vi.fn() }));

const failure = new Error('failed');
const TOTAL = 100;
const FIRST_CHUNK = 30;
const SECOND_CHUNK = 50;
const GIB = 1024;
const SIZE = 5;

function fakeUpdate(events: DownloadEvent[] = []): Update {
  return {
    version: '2.0.0',
    downloadAndInstall: vi.fn(async (onEvent?: (event: DownloadEvent) => void) => {
      events.forEach((event) => onEvent?.(event));
    }),
    close: vi.fn().mockResolvedValue(undefined),
  } as unknown as Update;
}

describe('updaterCheck', () => {
  it('does nothing outside Tauri', async () => {
    await expect(updaterCheck()).resolves.toBeNull();
    expect(check).not.toHaveBeenCalled();
  });

  it('does nothing on Android, which updates through its store', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 14)' });
    await expect(updaterCheck()).resolves.toBeNull();
    expect(check).not.toHaveBeenCalled();
  });

  it('asks the plugin on desktop and returns the update', async () => {
    const update = fakeUpdate();
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(check).mockResolvedValue(update);
    await expect(updaterCheck({ timeout: 1 })).resolves.toBe(update);
    expect(check).toHaveBeenCalledWith({ timeout: 1 });
  });

  it('wraps a failed check in an UpdaterError', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(check).mockRejectedValue(failure);
    await expect(updaterCheck()).rejects.toMatchObject({ name: 'UpdaterError', cause: failure });
  });
});

describe('updaterDownloadAndInstall', () => {
  it('reports cumulative progress with the announced total', async () => {
    const update = fakeUpdate([
      { event: 'Started', data: { contentLength: TOTAL } },
      { event: 'Progress', data: { chunkLength: FIRST_CHUNK } },
      { event: 'Progress', data: { chunkLength: SECOND_CHUNK } },
      { event: 'Finished' },
    ]);
    const progress: UpdaterProgress[] = [];
    await updaterDownloadAndInstall(update, (p) => progress.push(p));
    expect(progress).toEqual([
      { bytesDownloaded: FIRST_CHUNK, contentLength: TOTAL },
      { bytesDownloaded: FIRST_CHUNK + SECOND_CHUNK, contentLength: TOTAL },
    ]);
  });

  it('reports an unknown total as undefined', async () => {
    const update = fakeUpdate([
      { event: 'Started', data: {} },
      { event: 'Progress', data: { chunkLength: FIRST_CHUNK } },
    ]);
    const progress: UpdaterProgress[] = [];
    await updaterDownloadAndInstall(update, (p) => progress.push(p));
    expect(progress).toEqual([{ bytesDownloaded: FIRST_CHUNK, contentLength: undefined }]);
  });

  it('works without a progress callback and forwards the options', async () => {
    const update = fakeUpdate([{ event: 'Progress', data: { chunkLength: 1 } }]);
    await expect(updaterDownloadAndInstall(update, undefined, { timeout: 1 })).resolves.toBeUndefined();
    expect(update.downloadAndInstall).toHaveBeenCalledWith(expect.any(Function), { timeout: 1 });
  });

  it('wraps a failure in an UpdaterError naming the version', async () => {
    const update = fakeUpdate();
    vi.mocked(update.downloadAndInstall).mockRejectedValue(failure);
    const error = await updaterDownloadAndInstall(update).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UpdaterError);
    expect((error as Error).message).toContain('2.0.0');
  });
});

describe('updaterClose', () => {
  it('closes the update, and wraps a failure', async () => {
    const update = fakeUpdate();
    await updaterClose(update);
    expect(update.close).toHaveBeenCalledOnce();
    vi.mocked(update.close).mockRejectedValue(failure);
    await expect(updaterClose(update)).rejects.toBeInstanceOf(UpdaterError);
  });
});

describe('downloadAndExtractPack', () => {
  it('invokes the Rust command with the pack description', async () => {
    vi.mocked(invoke).mockResolvedValue(undefined);
    await downloadAndExtractPack('https://x.test/p', '/dest', 'abc', SIZE, undefined, true);
    expect(invoke).toHaveBeenCalledWith(
      'download_and_extract_pack',
      { url: 'https://x.test/p', destDir: '/dest', expectedSha256: 'abc', expectedSize: SIZE, loose: true },
      undefined,
    );
  });

  it('defaults to a non-loose pack and does not listen without a callback', async () => {
    vi.mocked(invoke).mockResolvedValue(undefined);
    await downloadAndExtractPack('u', 'd', 's', SIZE);
    expect(invoke).toHaveBeenCalledWith('download_and_extract_pack', expect.objectContaining({ loose: false }), undefined);
    expect(listen).not.toHaveBeenCalled();
  });

  it('forwards progress events, then stops listening', async () => {
    const unlisten = vi.fn();
    vi.mocked(listen).mockImplementation((_event, handler) => {
      (handler as (event: { payload: unknown }) => void)({ payload: { bytesDownloaded: FIRST_CHUNK } });
      return Promise.resolve(unlisten);
    });
    vi.mocked(invoke).mockResolvedValue(undefined);
    const onProgress = vi.fn();
    await downloadAndExtractPack('u', 'd', 's', SIZE, onProgress);
    expect(listen).toHaveBeenCalledWith('asset-sync://pack-progress', expect.any(Function));
    expect(onProgress).toHaveBeenCalledWith({ bytesDownloaded: FIRST_CHUNK });
    expect(unlisten).toHaveBeenCalledOnce();
  });

  it('wraps a failure in an AssetSyncError and still stops listening', async () => {
    const unlisten = vi.fn();
    vi.mocked(listen).mockResolvedValue(unlisten);
    vi.mocked(invoke).mockRejectedValue(failure);
    const error = await downloadAndExtractPack('https://x.test/p', 'd', 's', SIZE, vi.fn()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AssetSyncError);
    expect((error as Error).message).toContain('https://x.test/p');
    expect(unlisten).toHaveBeenCalledOnce();
  });
});

describe('availableDiskSpace', () => {
  it('returns the free bytes reported by Rust', async () => {
    vi.mocked(invoke).mockResolvedValue(GIB);
    await expect(availableDiskSpace('/data')).resolves.toBe(GIB);
    expect(invoke).toHaveBeenCalledWith('available_disk_space', { path: '/data' }, undefined);
  });

  it('wraps a failure in an AssetSyncError', async () => {
    vi.mocked(invoke).mockRejectedValue(failure);
    await expect(availableDiskSpace('/data')).rejects.toMatchObject({
      name: 'AssetSyncError',
      cause: expect.objectContaining({ name: 'CoreError', cause: failure }),
    });
  });
});
