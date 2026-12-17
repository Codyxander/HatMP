// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { mockIsTauri } from '../../setup.js';
import { updaterCheck, updaterDownloadAndInstall, updaterClose, UpdaterError } from '@tauri/updater';
import type { Update } from '@tauri/updater';

// The setup file does not mock @tauri-apps/plugin-updater, so this test
// provides its own mock for the plugin's `check` entry point.
const updaterStubs = vi.hoisted(() => ({
	check: vi.fn(),
}));
vi.mock('@tauri-apps/plugin-updater', () => ({ check: updaterStubs.check }));

type UpdateEvent =
	| { event: 'Started'; data: { contentLength?: number } }
	| { event: 'Progress'; data: { chunkLength: number } }
	| { event: 'Finished'; data: Record<string, never> };

function makeUpdate(version = '1.2.3', events: UpdateEvent[] = []) {
	return {
		version,
		currentVersion: '1.0.0',
		downloadAndInstall: vi.fn(async (onEvent: (event: UpdateEvent) => void) => {
			for (const event of events) onEvent(event);
		}),
		close: vi.fn().mockResolvedValue(undefined),
	} as unknown as Update & {
		downloadAndInstall: ReturnType<typeof vi.fn>;
		close: ReturnType<typeof vi.fn>;
	};
}

describe('tauri/updater', () => {
	describe('updaterCheck', () => {
		it('resolves to null in a plain browser tab (isTauri() === false) without calling the plugin', async () => {
			const result = await updaterCheck();

			expect(result).toBeNull();
			expect(updaterStubs.check).not.toHaveBeenCalled();
		});

		it('checks the configured endpoints on native and returns the available update', async () => {
			mockIsTauri.mockReturnValue(true);
			const update = makeUpdate('1.2.3');
			updaterStubs.check.mockResolvedValueOnce(update);

			const result = await updaterCheck({ headers: { 'x-token': 't' } });

			expect(result).toBe(update);
			expect(updaterStubs.check).toHaveBeenCalledWith({ headers: { 'x-token': 't' } });
		});

		it('returns null on native when the app is up to date', async () => {
			mockIsTauri.mockReturnValue(true);
			updaterStubs.check.mockResolvedValueOnce(null);

			expect(await updaterCheck()).toBeNull();
		});

		it('resolves to null on Android even on native (updates ship as a new APK)', async () => {
			mockIsTauri.mockReturnValue(true);
			vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' });

			const result = await updaterCheck();

			expect(result).toBeNull();
			expect(updaterStubs.check).not.toHaveBeenCalled();
		});

		it('wraps a failed check into an UpdaterError preserving the cause (supported platforms only)', async () => {
			mockIsTauri.mockReturnValue(true);
			const original = new Error('invalid manifest signature');
			updaterStubs.check.mockRejectedValueOnce(original);

			const err = await updaterCheck().then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(UpdaterError);
			expect((err as UpdaterError).name).toBe('UpdaterError');
			expect((err as UpdaterError).message).toBe('updaterCheck: failed');
			expect((err as UpdaterError).cause).toBe(original);
		});
	});

	describe('updaterDownloadAndInstall', () => {
		it('streams cumulative progress and the content length to onProgress', async () => {
			const onProgress = vi.fn();
			const update = makeUpdate('1.2.3', [
				{ event: 'Started', data: { contentLength: 100 } },
				{ event: 'Progress', data: { chunkLength: 40 } },
				{ event: 'Progress', data: { chunkLength: 60 } },
			]);

			await updaterDownloadAndInstall(update, onProgress);

			expect(onProgress).toHaveBeenCalledTimes(2);
			expect(onProgress).toHaveBeenNthCalledWith(1, { bytesDownloaded: 40, contentLength: 100 });
			expect(onProgress).toHaveBeenNthCalledWith(2, { bytesDownloaded: 100, contentLength: 100 });
			expect(update.downloadAndInstall).toHaveBeenCalledTimes(1);
			// No install options given: the second argument is undefined
			expect(update.downloadAndInstall.mock.calls[0]?.[1]).toBeUndefined();
		});

		it('keeps contentLength undefined when the server did not send it', async () => {
			const onProgress = vi.fn();
			const update = makeUpdate('1.2.3', [
				{ event: 'Started', data: {} },
				{ event: 'Progress', data: { chunkLength: 10 } },
			]);

			await updaterDownloadAndInstall(update, onProgress);

			expect(onProgress).toHaveBeenCalledWith({ bytesDownloaded: 10, contentLength: undefined });
		});

		it('forwards download/install options to the update', async () => {
			const update = makeUpdate('1.2.3', []);
			const options = { restartAfterInstall: false };

			await updaterDownloadAndInstall(update, undefined, options);

			expect(update.downloadAndInstall).toHaveBeenCalledWith(expect.any(Function), options);
		});

		it('wraps a failed download/install into an UpdaterError naming the version', async () => {
			const original = new Error('signature verification failed');
			const update = makeUpdate('9.9.9');
			(update.downloadAndInstall as ReturnType<typeof vi.fn>).mockRejectedValueOnce(original);

			const err = await updaterDownloadAndInstall(update).then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(UpdaterError);
			expect((err as UpdaterError).name).toBe('UpdaterError');
			expect((err as UpdaterError).message).toBe('updaterDownloadAndInstall: failed for version "9.9.9"');
			expect((err as UpdaterError).cause).toBe(original);
		});
	});

	describe('updaterClose', () => {
		it('releases the update resource held by the backend', async () => {
			const update = makeUpdate('1.2.3');

			await updaterClose(update);

			expect(update.close).toHaveBeenCalledTimes(1);
			expect(update.close).toHaveBeenCalledWith();
		});

		it('wraps a failed release into an UpdaterError preserving the cause', async () => {
			const original = new Error('resource already freed');
			const update = makeUpdate('1.2.3');
			(update.close as ReturnType<typeof vi.fn>).mockRejectedValueOnce(original);

			const err = await updaterClose(update).then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(UpdaterError);
			expect((err as UpdaterError).name).toBe('UpdaterError');
			expect((err as UpdaterError).message).toBe('updaterClose: failed');
			expect((err as UpdaterError).cause).toBe(original);
		});
	});
});
