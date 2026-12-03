// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocalState, Pack, RemoteManifest } from '../../src/ts/manifestIO.ts';
import { SyncAssetsError, syncAssets, type SyncProgress } from '../../src/ts/sync-assets.ts';

const mocks = vi.hoisted(() => ({
  fetchRemoteManifest: vi.fn(),
  readLocalState: vi.fn(),
  writeLocalState: vi.fn(),
  getAssetsDir: vi.fn(),
  getAssetsBaseUrl: vi.fn(),
  downloadAndExtractPack: vi.fn(),
  availableDiskSpace: vi.fn(),
  keepScreenOn: vi.fn(),
  keepScreenOff: vi.fn(),
  pathJoin: vi.fn(),
  logWarn: vi.fn(),
  osPlatform: vi.fn(),
}));

vi.mock('../../src/ts/manifestIO.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/ts/manifestIO.ts')>()),
  fetchRemoteManifest: mocks.fetchRemoteManifest,
  readLocalState: mocks.readLocalState,
  writeLocalState: mocks.writeLocalState,
  getAssetsDir: mocks.getAssetsDir,
  getAssetsBaseUrl: mocks.getAssetsBaseUrl,
}));
vi.mock('../../src/tauri/asset-sync.ts', () => ({
  downloadAndExtractPack: mocks.downloadAndExtractPack,
  availableDiskSpace: mocks.availableDiskSpace,
}));
vi.mock('../../src/tauri/keep-screen-on.ts', () => ({
  keepScreenOn: mocks.keepScreenOn,
  keepScreenOff: mocks.keepScreenOff,
}));
vi.mock('../../src/tauri/path.ts', () => ({ pathJoin: mocks.pathJoin }));
vi.mock('../../src/tauri/log.ts', () => ({ logWarn: mocks.logWarn }));
vi.mock('../../src/tauri/os.ts', () => ({ osPlatform: mocks.osPlatform }));

const BASE = 'https://cdn.test';
const SIZE_A = 100;
const SIZE_B = 50;
const ANDROID_SIZE = 40;
const FREE_SPACE = 10_000;
const ATTEMPTS = 4;
const SECOND = 2;
const CHUNK = 10;
const HTTP_FORBIDDEN = 403;
const HTTP_SERVER_ERROR = 503;

const packA: Pack = { id: 'a', version: 1, path: 'pack-a', url: 'a.zip', sha256: 'sha-a', size: SIZE_A };
const packB: Pack = {
  id: 'b',
  version: SECOND,
  path: 'pack-b',
  url: 'b.zip',
  sha256: 'sha-b',
  size: SIZE_B,
  loose: true,
  android: { url: 'b-android.zip', sha256: 'sha-b-android', size: ANDROID_SIZE },
};

const emptyState = (): LocalState => ({ packs: {} });
const installedState = (): LocalState => ({ packs: { old: { version: 1, sha256: 'x', installedAt: 'then' } } });

function arrange(manifest: RemoteManifest, state: LocalState = emptyState()): void {
  mocks.readLocalState.mockResolvedValue(state);
  mocks.fetchRemoteManifest.mockResolvedValue(manifest);
}

/** Runs syncAssets while letting its retry delays elapse on the fake clock. */
async function runWithTimers<T>(promise: Promise<T>): Promise<PromiseSettledResult<T>> {
  const settled = Promise.allSettled([promise]);
  await vi.runAllTimersAsync();
  const [result] = await settled;
  return result as PromiseSettledResult<T>;
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.getAssetsBaseUrl.mockReturnValue(BASE);
  mocks.getAssetsDir.mockResolvedValue('/assets');
  mocks.availableDiskSpace.mockResolvedValue(FREE_SPACE);
  mocks.pathJoin.mockImplementation((...parts: string[]) => Promise.resolve(parts.join('/')));
  mocks.osPlatform.mockReturnValue('windows');
  mocks.downloadAndExtractPack.mockResolvedValue(undefined);
  mocks.writeLocalState.mockResolvedValue(undefined);
  mocks.keepScreenOn.mockResolvedValue(undefined);
  mocks.keepScreenOff.mockResolvedValue(undefined);
  mocks.logWarn.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('syncAssets when everything is installed', () => {
  it('returns immediately, without starting, locking the screen or downloading', async () => {
    const state: LocalState = { packs: { a: { version: 1, sha256: '', installedAt: '' } } };
    arrange({ packs: [packA] }, state);
    const onStart = vi.fn();
    await syncAssets({ onStart });
    expect(onStart).not.toHaveBeenCalled();
    expect(mocks.keepScreenOn).not.toHaveBeenCalled();
    expect(mocks.downloadAndExtractPack).not.toHaveBeenCalled();
  });
});

describe('syncAssets downloading', () => {
  it('downloads each pending pack, records it and reports progress', async () => {
    arrange({ packs: [packA, packB] });
    const progress: SyncProgress[] = [];
    const onStart = vi.fn();
    await syncAssets({ onStart, onProgress: (p) => progress.push(p) });

    expect(onStart).toHaveBeenCalledOnce();
    const total = SIZE_A + SIZE_B;
    expect(progress.at(-1)).toEqual({ completedBytes: total, totalBytes: total });
    expect(mocks.downloadAndExtractPack).toHaveBeenNthCalledWith(
      1, `${BASE}/a.zip`, '/assets/pack-a', 'sha-a', SIZE_A, expect.any(Function), false,
    );
    expect(mocks.downloadAndExtractPack).toHaveBeenNthCalledWith(
      SECOND, `${BASE}/b.zip`, '/assets/pack-b', 'sha-b', SIZE_B, expect.any(Function), true,
    );
    const written = mocks.writeLocalState.mock.calls.at(-1)?.[0] as LocalState;
    expect(Object.keys(written.packs)).toEqual(['a', 'b']);
    expect(written.packs['b']).toMatchObject({ version: 2, sha256: 'sha-b' });
    expect(mocks.writeLocalState).toHaveBeenCalledTimes(SECOND);
  });

  it('adds the bytes of the current pack to the ones already completed', async () => {
    arrange({ packs: [packA, packB] });
    mocks.downloadAndExtractPack.mockImplementation(
      (_url: string, _dest: string, _sha: string, _size: number, onProgress: (p: { bytesDownloaded: number }) => void) => {
        onProgress({ bytesDownloaded: CHUNK });
        return Promise.resolve();
      },
    );
    const progress: SyncProgress[] = [];
    await syncAssets({ onProgress: (p) => progress.push(p) });
    expect(progress.map((p) => p.completedBytes)).toEqual([CHUNK, SIZE_A, SIZE_A + CHUNK, SIZE_A + SIZE_B]);
  });

  it('uses the Android variant of a pack on Android', async () => {
    arrange({ packs: [packB] });
    mocks.osPlatform.mockReturnValue('android');
    await syncAssets();
    expect(mocks.downloadAndExtractPack).toHaveBeenCalledWith(
      `${BASE}/b-android.zip`, '/assets/pack-b', 'sha-b-android', ANDROID_SIZE, expect.any(Function), true,
    );
  });

  it('keeps the screen on only while downloading', async () => {
    arrange({ packs: [packA] });
    await syncAssets();
    expect(mocks.keepScreenOn).toHaveBeenCalledOnce();
    expect(mocks.keepScreenOff).toHaveBeenCalledOnce();
  });

  it('refuses to start without enough free disk space, and releases the screen', async () => {
    arrange({ packs: [packA] });
    mocks.availableDiskSpace.mockResolvedValue(SIZE_A);
    const result = await runWithTimers(syncAssets());
    expect(result).toMatchObject({ status: 'rejected', reason: expect.any(SyncAssetsError) });
    expect((result as PromiseRejectedResult).reason.message).toContain('insufficient disk space');
    expect(mocks.downloadAndExtractPack).not.toHaveBeenCalled();
    expect(mocks.keepScreenOff).toHaveBeenCalledOnce();
  });
});

describe('syncAssets retries', () => {
  it('retries a failed download and succeeds', async () => {
    arrange({ packs: [packA] });
    mocks.downloadAndExtractPack.mockRejectedValueOnce(new Error('timeout')).mockResolvedValue(undefined);
    const result = await runWithTimers(syncAssets());
    expect(result.status).toBe('fulfilled');
    expect(mocks.downloadAndExtractPack).toHaveBeenCalledTimes(SECOND);
  });

  it('gives up after four attempts with a SyncAssetsError carrying the last error', async () => {
    arrange({ packs: [packA] });
    const lastError = new Error('still down');
    mocks.downloadAndExtractPack.mockRejectedValue(lastError);
    const result = await runWithTimers(syncAssets());
    const reason = (result as PromiseRejectedResult).reason as SyncAssetsError;
    expect(reason).toBeInstanceOf(SyncAssetsError);
    expect(reason.message).toContain(`after ${ATTEMPTS} attempts`);
    expect(reason.cause).toBe(lastError);
    expect(mocks.downloadAndExtractPack).toHaveBeenCalledTimes(ATTEMPTS);
    expect(mocks.keepScreenOff).toHaveBeenCalledOnce();
  });

  it('does not retry errors that cannot succeed later, even when wrapped', async () => {
    arrange({ packs: [packA] });
    const inner = new Error("dest_dir must not contain '..' components");
    mocks.downloadAndExtractPack.mockRejectedValue(new Error('wrapper', { cause: inner }));
    const result = await runWithTimers(syncAssets());
    expect((result as PromiseRejectedResult).reason.message).toContain('after 1 attempt');
    expect(mocks.downloadAndExtractPack).toHaveBeenCalledTimes(1);
  });
});

describe('syncAssets when the manifest cannot be fetched', () => {
  it('fails on a first launch, with nothing installed', async () => {
    arrange({ packs: [] });
    mocks.fetchRemoteManifest.mockRejectedValue(new Error('offline'));
    const result = await runWithTimers(syncAssets());
    expect(result.status).toBe('rejected');
    expect(mocks.fetchRemoteManifest).toHaveBeenCalledTimes(ATTEMPTS);
  });

  it('keeps playing with the local install when the network is down, and warns', async () => {
    arrange({ packs: [] }, installedState());
    mocks.fetchRemoteManifest.mockRejectedValue(new Error('offline'));
    const result = await runWithTimers(syncAssets());
    expect(result.status).toBe('fulfilled');
    expect(mocks.logWarn).toHaveBeenCalledWith(expect.stringContaining('continuing with the local install'));
    expect(mocks.downloadAndExtractPack).not.toHaveBeenCalled();
  });

  it('survives a failing logger while falling back', async () => {
    arrange({ packs: [] }, installedState());
    mocks.fetchRemoteManifest.mockRejectedValue(new Error('offline'));
    mocks.logWarn.mockRejectedValue(new Error('log broken'));
    const result = await runWithTimers(syncAssets());
    expect(result.status).toBe('fulfilled');
  });

  it('does not fall back when the server refuses the request (4xx)', async () => {
    arrange({ packs: [] }, installedState());
    mocks.fetchRemoteManifest.mockRejectedValue(Object.assign(new Error('refused'), { status: HTTP_FORBIDDEN }));
    const result = await runWithTimers(syncAssets());
    expect(result.status).toBe('rejected');
  });

  it('falls back on a server error (5xx), which may be temporary', async () => {
    arrange({ packs: [] }, installedState());
    mocks.fetchRemoteManifest.mockRejectedValue(Object.assign(new Error('busy'), { status: HTTP_SERVER_ERROR }));
    const result = await runWithTimers(syncAssets());
    expect(result.status).toBe('fulfilled');
  });

  it('does not fall back when the CDN URL is not configured', async () => {
    arrange({ packs: [] }, installedState());
    mocks.fetchRemoteManifest.mockRejectedValue(new Error('VITE_ASSETS_BASE_URL is not configured'));
    const result = await runWithTimers(syncAssets());
    expect(result.status).toBe('rejected');
    expect(mocks.fetchRemoteManifest).toHaveBeenCalledTimes(1);
  });
});
