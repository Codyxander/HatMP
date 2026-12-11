import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockInvoke, mockListen } from '../../setup.js';
import { downloadAndExtractPack, availableDiskSpace, AssetSyncError } from '@tauri/asset-sync';
import { CoreError } from '@tauri/core';

describe('tauri/asset-sync', () => {
	beforeEach(() => {
		// setup.js's afterEach mockReset() wipes vi.fn() implementations:
		// re-establish the plugin mock defaults on every test.
		mockInvoke.mockResolvedValue(undefined);
		mockListen.mockImplementation(() => vi.fn());
	});

	describe('downloadAndExtractPack', () => {
		it('invokes the Rust command with all pack parameters and loose=false by default', async () => {
			await downloadAndExtractPack('https://r2.example.com/pack.zip', 'C:/app/packs/base', 'abc123', 1024);

			expect(mockInvoke).toHaveBeenCalledTimes(1);
			expect(mockInvoke).toHaveBeenCalledWith('download_and_extract_pack', {
				url: 'https://r2.example.com/pack.zip',
				destDir: 'C:/app/packs/base',
				expectedSha256: 'abc123',
				expectedSize: 1024,
				loose: false,
			}, undefined);
		});

		it('passes loose=true through to the command', async () => {
			await downloadAndExtractPack('https://r2.example.com/loose.zip', 'C:/app/packs/base', 'abc123', 1024, undefined, true);

			expect(mockInvoke).toHaveBeenCalledWith('download_and_extract_pack', expect.objectContaining({ loose: true }), undefined);
		});

		it('does not subscribe to progress events when no onProgress is given', async () => {
			await downloadAndExtractPack('https://r2.example.com/pack.zip', 'dest', 'sha', 1);

			expect(mockListen).not.toHaveBeenCalled();
		});

		it('subscribes to pack progress events and forwards the payload to onProgress', async () => {
			const onProgress = vi.fn();

			await downloadAndExtractPack('https://r2.example.com/pack.zip', 'dest', 'sha', 100, onProgress);

			expect(mockListen).toHaveBeenCalledTimes(1);
			expect(mockListen).toHaveBeenCalledWith('asset-sync://pack-progress', expect.any(Function));

			const handler = mockListen.mock.calls[0]?.[1] as (event: { payload: unknown }) => void;
			handler({ payload: { bytesDownloaded: 42 } });

			expect(onProgress).toHaveBeenCalledWith({ bytesDownloaded: 42 });
		});

		it('unlistens from the progress event once the download completes', async () => {
			const onProgress = vi.fn();

			await downloadAndExtractPack('https://r2.example.com/pack.zip', 'dest', 'sha', 100, onProgress);

			const unlisten = mockListen.mock.results[0]?.value as () => void;
			expect(unlisten).toHaveBeenCalledTimes(1);
		});

		it('wraps a failed download into an AssetSyncError preserving the cause, and still unlistens', async () => {
			const original = new Error('sha mismatch');
			mockInvoke.mockRejectedValueOnce(original);
			const onProgress = vi.fn();

			const err = await downloadAndExtractPack('https://r2.example.com/pack.zip', 'dest', 'sha', 100, onProgress).then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(AssetSyncError);
			expect((err as AssetSyncError).name).toBe('AssetSyncError');
			expect((err as AssetSyncError).message).toBe('downloadAndExtractPack: failed for "https://r2.example.com/pack.zip"');
			// The cause is the CoreError thrown by tauriInvoke, which itself wraps
			// the original backend error on its own `cause`.
			const cause = (err as AssetSyncError).cause as CoreError;
			expect(cause).toBeInstanceOf(CoreError);
			expect(cause.cause).toBe(original);
			// finally block: the listener must be removed even on failure
			const unlisten = mockListen.mock.results[0]?.value as () => void;
			expect(unlisten).toHaveBeenCalledTimes(1);
		});
	});

	describe('availableDiskSpace', () => {
		it('invokes the Rust command with the path and returns the byte count', async () => {
			mockInvoke.mockResolvedValueOnce(5368709120);

			const result = await availableDiskSpace('C:/');

			expect(result).toBe(5368709120);
			expect(mockInvoke).toHaveBeenCalledWith('available_disk_space', { path: 'C:/' }, undefined);
		});

		it('wraps a failed check into an AssetSyncError preserving the cause', async () => {
			const original = new Error('statfs failed');
			mockInvoke.mockRejectedValueOnce(original);

			const err = await availableDiskSpace('C:/').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(AssetSyncError);
			expect((err as AssetSyncError).name).toBe('AssetSyncError');
			expect((err as AssetSyncError).message).toBe('availableDiskSpace: failed for "C:/"');
			const cause = (err as AssetSyncError).cause as CoreError;
			expect(cause).toBeInstanceOf(CoreError);
			expect(cause.cause).toBe(original);
		});
	});
});
