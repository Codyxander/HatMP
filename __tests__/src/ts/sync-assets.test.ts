import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SyncAssetsError, syncAssets, type SyncProgress } from '@ts/sync-assets';
import {
	fetchRemoteManifest,
	readLocalState,
	writeLocalState,
	getAssetsDir,
	type LocalState,
	type RemoteManifest,
	type Pack,
} from '@ts/manifestIO';
import { downloadAndExtractPack, availableDiskSpace } from '@tauri/asset-sync';
import { keepScreenOn, keepScreenOff } from '@tauri/keep-screen-on';
import { pathJoin } from '@tauri/path';
import { logWarn } from '@tauri/log';
import { osPlatform } from '@tauri/os';

/**
 * syncAssets: diffs the remote manifest against the local state, then
 * downloads pending packs one at a time with retries (2s/4s/8s backoff).
 * ManifestIO's IO functions are mocked; its pure helpers (diffPacks,
 * resolvePackDescriptor, getAssetsBaseUrl) run for real.
 */

vi.mock('@ts/manifestIO', async (importOriginal) => {
	const actual = await importOriginal<typeof import('@ts/manifestIO')>();
	return {
		...actual,
		fetchRemoteManifest: vi.fn(),
		readLocalState: vi.fn(),
		writeLocalState: vi.fn(),
		getAssetsDir: vi.fn(),
	};
});
vi.mock('@tauri/asset-sync', () => ({
	downloadAndExtractPack: vi.fn(),
	availableDiskSpace: vi.fn(),
}));
vi.mock('@tauri/keep-screen-on', () => ({
	keepScreenOn: vi.fn(),
	keepScreenOff: vi.fn(),
}));
vi.mock('@tauri/path', () => ({
	pathJoin: vi.fn(),
}));
vi.mock('@tauri/log', () => ({
	logWarn: vi.fn(),
}));
vi.mock('@tauri/os', () => ({
	osPlatform: vi.fn(),
}));

const pack = (overrides: Partial<Pack> = {}): Pack => ({
	id: 'sprites',
	version: 2,
	url: 'packs/sprites-v2.zip',
	sha256: 'sha-sprites',
	size: 1_000_000,
	path: 'packs/sprites',
	...overrides,
});

const manifest = (packs: Pack[]): RemoteManifest => ({ packs });

const localState = (packs: LocalState['packs']): LocalState => ({ packs });

/** Drives syncAssets() to completion through the retry sleeps. */
async function settle(promise: Promise<unknown>): Promise<void> {
	await Promise.race([vi.runAllTimersAsync().then(() => promise), promise]);
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.mocked(pathJoin).mockImplementation(async (...parts: string[]) => parts.join('/'));
	vi.mocked(osPlatform).mockReturnValue('windows');
	vi.mocked(getAssetsDir).mockResolvedValue('/mock/local/data/assets');
	vi.mocked(availableDiskSpace).mockResolvedValue(1_000_000_000);
	vi.mocked(keepScreenOn).mockResolvedValue(undefined);
	vi.mocked(keepScreenOff).mockResolvedValue(undefined);
	vi.mocked(writeLocalState).mockResolvedValue(undefined);
	vi.mocked(readLocalState).mockResolvedValue(localState({}));
	vi.stubEnv('VITE_ASSETS_BASE_URL', 'https://cdn.example.com');
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
});

describe('SyncAssetsError', () => {
	it('carries a cause chain and its own name', () => {
		const cause = new Error('root cause');
		const err = new SyncAssetsError('wrapper', cause);
		expect(err.name).toBe('SyncAssetsError');
		expect(err.message).toBe('wrapper');
		expect(err.cause).toBe(cause);
	});
});

describe('syncAssets — up-to-date install', () => {
	it('does nothing (and never reveals the overlay) when no pack is pending', async () => {
		vi.mocked(fetchRemoteManifest).mockResolvedValue(manifest([pack()]));
		vi.mocked(readLocalState).mockResolvedValue(
			localState({ sprites: { version: 2, sha256: 'sha-sprites', installedAt: 'now' } })
		);
		const onStart = vi.fn();

		await syncAssets({ onStart });

		expect(onStart).not.toHaveBeenCalled();
		expect(keepScreenOn).not.toHaveBeenCalled();
		expect(keepScreenOff).not.toHaveBeenCalled();
		expect(downloadAndExtractPack).not.toHaveBeenCalled();
		expect(writeLocalState).not.toHaveBeenCalled();
	});
});

describe('syncAssets — happy path', () => {
	it('downloads pending packs one at a time and records them', async () => {
		vi.mocked(fetchRemoteManifest).mockResolvedValue(manifest([pack(), pack({ id: 'audio', path: 'packs/audio', url: 'packs/audio.zip', sha256: 'sha-audio', size: 500 })]));
		vi.mocked(downloadAndExtractPack).mockResolvedValue(undefined);
		const onStart = vi.fn();
		const progress: SyncProgress[] = [];

		await syncAssets({ onStart, onProgress: (p) => progress.push({ ...p }) });

		expect(onStart).toHaveBeenCalledOnce(); // at most once, only with pending work
		expect(downloadAndExtractPack).toHaveBeenCalledTimes(2);

		const first = vi.mocked(downloadAndExtractPack).mock.calls[0]!;
		expect(first[0]).toBe('https://cdn.example.com/packs/sprites-v2.zip');
		expect(first[1]).toBe('/mock/local/data/assets/packs/sprites');
		expect(first[2]).toBe('sha-sprites');
		expect(first[3]).toBe(1_000_000);
		expect(first[5]).toBe(false); // loose

		const second = vi.mocked(downloadAndExtractPack).mock.calls[1]!;
		expect(second[1]).toBe('/mock/local/data/assets/packs/audio');

		expect(writeLocalState).toHaveBeenCalledTimes(2);
		const saved = vi.mocked(writeLocalState).mock.calls[0]![0];
		expect(saved.packs.sprites).toMatchObject({ version: 2, sha256: 'sha-sprites' });
		expect(typeof saved.packs.sprites?.installedAt).toBe('string');

		// Final progress event after each pack: totals the manifest sizes.
		const last = progress.at(-1);
		expect(last).toEqual({ completedBytes: 1_000_500, totalBytes: 1_000_500 });
	});

	it('forwards download progress as completed bytes within the running total', async () => {
		vi.mocked(fetchRemoteManifest).mockResolvedValue(manifest([pack()]));
		vi.mocked(downloadAndExtractPack).mockImplementation(async (_url, _dir, _sha, _size, onProgress) => {
			onProgress?.({ bytesDownloaded: 400_000 });
		});
		const progress: SyncProgress[] = [];

		await syncAssets({ onProgress: (p) => progress.push({ ...p }) });

		expect(progress[0]).toEqual({ completedBytes: 400_000, totalBytes: 1_000_000 });
		expect(progress.at(-1)).toEqual({ completedBytes: 1_000_000, totalBytes: 1_000_000 });
	});

	it('passes loose=true for a loose pack', async () => {
		vi.mocked(fetchRemoteManifest).mockResolvedValue(manifest([pack({ loose: true })]));
		vi.mocked(downloadAndExtractPack).mockResolvedValue(undefined);

		await syncAssets();

		expect(vi.mocked(downloadAndExtractPack).mock.calls[0]?.[5]).toBe(true);
	});

	it('uses the android descriptor when running on android', async () => {
		vi.mocked(osPlatform).mockReturnValue('android');
		vi.mocked(fetchRemoteManifest).mockResolvedValue(
			manifest([pack({ android: { url: 'packs/android.zip', sha256: 'sha-droid', size: 300 } })])
		);
		vi.mocked(downloadAndExtractPack).mockResolvedValue(undefined);

		await syncAssets();

		const call = vi.mocked(downloadAndExtractPack).mock.calls[0]!;
		expect(call[0]).toBe('https://cdn.example.com/packs/android.zip');
		expect(call[3]).toBe(300);
	});

	it('keeps the screen on during the whole sync, whatever the outcome', async () => {
		vi.mocked(fetchRemoteManifest).mockResolvedValue(manifest([pack()]));
		vi.mocked(downloadAndExtractPack).mockRejectedValue(new Error('network down'));

		await settle(expect(syncAssets()).rejects.toThrow(SyncAssetsError));
		expect(keepScreenOn).toHaveBeenCalledOnce();
		expect(keepScreenOff).toHaveBeenCalledOnce(); // finally{} ran despite the failure
	});
});

describe('syncAssets — disk space guard', () => {
	it('refuses to download when free space is under total × 1.2', async () => {
		vi.mocked(fetchRemoteManifest).mockResolvedValue(manifest([pack(), pack({ id: 'audio', path: 'packs/audio', url: 'packs/audio.zip', sha256: 'sha-audio', size: 500 })]));
		vi.mocked(availableDiskSpace).mockResolvedValue(1_100_000); // need ~1_200_600

		const error = await syncAssets().catch((e: unknown) => e);
		expect(error).toBeInstanceOf(SyncAssetsError);
		expect((error as Error).message).toContain('insufficient disk space');
		expect(downloadAndExtractPack).not.toHaveBeenCalled();
	});
});

describe('syncAssets — manifest failures', () => {
	it('fails when the manifest is unreachable and nothing is installed yet', async () => {
		vi.mocked(fetchRemoteManifest).mockRejectedValue(new Error('network down'));

		await settle(expect(syncAssets()).rejects.toThrow(SyncAssetsError));
	});

	it('surfaces a 4xx manifest answer even with a usable local install', async () => {
		vi.mocked(readLocalState).mockResolvedValue(
			localState({ sprites: { version: 1, sha256: 'x', installedAt: 'now' } })
		);
		const refused = Object.assign(new Error('fetchRemoteManifest: HTTP 403'), { status: 403 });
		vi.mocked(fetchRemoteManifest).mockRejectedValue(refused);

		// withRetry wraps the refusal after a single (non-retried) attempt.
		const error = (await syncAssets().catch((e: unknown) => e)) as SyncAssetsError;
		expect(error).toBeInstanceOf(SyncAssetsError);
		expect(error.message).toContain('failed after 1 attempt');
		expect((error.cause as { status?: number }).status).toBe(403);
	});

	it('fails on a missing base URL even with a usable local install', async () => {
		vi.stubEnv('VITE_ASSETS_BASE_URL', undefined);
		vi.mocked(readLocalState).mockResolvedValue(
			localState({ sprites: { version: 1, sha256: 'x', installedAt: 'now' } })
		);
		vi.mocked(fetchRemoteManifest).mockRejectedValue(
			new Error('VITE_ASSETS_BASE_URL is not configured')
		);

		const error = (await syncAssets().catch((e: unknown) => e)) as SyncAssetsError;
		expect(error).toBeInstanceOf(SyncAssetsError);
		expect(String(error.cause)).toContain('VITE_ASSETS_BASE_URL is not configured');
	});

	it('continues offline with a usable local install on a network failure', async () => {
		vi.mocked(readLocalState).mockResolvedValue(
			localState({ sprites: { version: 1, sha256: 'x', installedAt: 'now' } })
		);
		vi.mocked(fetchRemoteManifest).mockRejectedValue(new Error('network down'));

		await settle(expect(syncAssets()).resolves.toBeUndefined());
		expect(logWarn).toHaveBeenCalledOnce();
		expect(String(vi.mocked(logWarn).mock.calls[0]?.[0])).toContain('manifest unreachable');
		expect(keepScreenOn).not.toHaveBeenCalled();
	});

	it('retries transient failures with the 2s/4s/8s backoff before failing', async () => {
		const attempts = [new Error('boom'), new Error('boom'), new Error('boom'), new Error('boom')];
		vi.mocked(fetchRemoteManifest).mockImplementation(() => {
			const error = attempts.shift();
			return error ? Promise.reject(error) : Promise.resolve(manifest([]));
		});

		await settle(expect(syncAssets()).rejects.toThrow(SyncAssetsError));
		expect(fetchRemoteManifest).toHaveBeenCalledTimes(4); // 1 + 3 retries
	});

	it('stops early on a non-retryable error (nested in the cause chain)', async () => {
		vi.mocked(fetchRemoteManifest).mockRejectedValue(
			new SyncAssetsError('wrapper', new Error('url is not an allowed R2 host'))
		);

		await settle(expect(syncAssets()).rejects.toThrow(SyncAssetsError));
		expect(fetchRemoteManifest).toHaveBeenCalledTimes(1);
	});
});

describe('syncAssets — download failures', () => {
	it('succeeds after transient download failures (retry then pass)', async () => {
		vi.mocked(fetchRemoteManifest).mockResolvedValue(manifest([pack()]));
		vi.mocked(downloadAndExtractPack)
			.mockRejectedValueOnce(new Error('network hiccup'))
			.mockRejectedValueOnce(new Error('network hiccup'))
			.mockResolvedValue(undefined);

		await settle(expect(syncAssets()).resolves.toBeUndefined());
		expect(downloadAndExtractPack).toHaveBeenCalledTimes(3);
		expect(writeLocalState).toHaveBeenCalledOnce();
	});

	it('fails after 4 attempts and never writes the state', async () => {
		vi.mocked(fetchRemoteManifest).mockResolvedValue(manifest([pack()]));
		vi.mocked(downloadAndExtractPack).mockRejectedValue(new Error('always fails'));

		await settle(
			expect(syncAssets()).rejects.toThrow(
				'syncAssets: downloading pack "sprites" failed after 4 attempts'
			)
		);
		expect(writeLocalState).not.toHaveBeenCalled();
	});

	it('fails after a single attempt on a non-retryable download error', async () => {
		vi.mocked(fetchRemoteManifest).mockResolvedValue(manifest([pack()]));
		vi.mocked(downloadAndExtractPack).mockRejectedValue(
			new Error('syncAssets: dest_dir must not contain \'..\' components')
		);

		await settle(
			expect(syncAssets()).rejects.toThrow('failed after 1 attempt')
		);
		expect(downloadAndExtractPack).toHaveBeenCalledTimes(1);
	});

	it('invokes onStart exactly once even across retries', async () => {
		vi.mocked(fetchRemoteManifest).mockResolvedValue(manifest([pack()]));
		vi.mocked(downloadAndExtractPack)
			.mockRejectedValueOnce(new Error('flaky'))
			.mockResolvedValue(undefined);
		const onStart = vi.fn();

		await settle(syncAssets({ onStart }));
		expect(onStart).toHaveBeenCalledOnce();
	});
});
