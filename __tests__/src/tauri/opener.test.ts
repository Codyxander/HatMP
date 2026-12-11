import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockIsTauri, mockOpenUrl, mockOpenPath, mockRevealItemInDir } from '../../setup.js';
import { openerOpenUrl, openerOpenPath, openerRevealItemInDir, OpenerError } from '@tauri/opener';

describe('tauri/opener', () => {
	beforeEach(() => {
		// setup.js's afterEach mockReset() wipes vi.fn() implementations.
		mockIsTauri.mockReturnValue(false);
	});

	describe('openerOpenUrl', () => {
		it('opens a new browser tab via window.open on web (isTauri() === false)', async () => {
			const winOpen = vi.fn().mockReturnValue({});
			vi.stubGlobal('open', winOpen);

			await openerOpenUrl('https://example.com');

			expect(winOpen).toHaveBeenCalledTimes(1);
			expect(winOpen).toHaveBeenCalledWith('https://example.com', '_blank', 'noopener,noreferrer');
			// The Tauri plugin must not be touched on the web code path
			expect(mockOpenUrl).not.toHaveBeenCalled();
		});

		it('rejects with an OpenerError when the browser blocks the popup', async () => {
			vi.stubGlobal('open', vi.fn().mockReturnValue(null));

			const err = await openerOpenUrl('https://example.com').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(OpenerError);
			expect((err as OpenerError).name).toBe('OpenerError');
			expect((err as OpenerError).message).toBe('openerOpenUrl: failed for "https://example.com"');
			expect((err as OpenerError).cause).toBeInstanceOf(Error);
			expect(((err as OpenerError).cause as Error).message).toBe('window.open was blocked by the browser');
		});

		it('calls the plugin openUrl on native, with and without openWith', async () => {
			mockIsTauri.mockReturnValue(true);

			await openerOpenUrl('https://example.com');
			expect(mockOpenUrl).toHaveBeenCalledTimes(1);
			expect(mockOpenUrl.mock.calls[0]?.[0]).toBe('https://example.com');
			expect(mockOpenUrl.mock.calls[0]?.[1]).toBeUndefined();

			await openerOpenUrl('https://example.com', 'firefox');
			expect(mockOpenUrl).toHaveBeenLastCalledWith('https://example.com', 'firefox');
		});

		it('wraps a plugin failure into an OpenerError preserving the cause', async () => {
			mockIsTauri.mockReturnValue(true);
			const original = new Error('plugin refused');
			mockOpenUrl.mockRejectedValueOnce(original);

			const err = await openerOpenUrl('https://example.com').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(OpenerError);
			expect((err as OpenerError).name).toBe('OpenerError');
			expect((err as OpenerError).message).toBe('openerOpenUrl: failed for "https://example.com"');
			expect((err as OpenerError).cause).toBe(original);
		});
	});

	describe('openerOpenPath (native only)', () => {
		it('calls the plugin openPath with the path and optional app id', async () => {
			await openerOpenPath('C:/game/save.dat', 'notepad');
			expect(mockOpenPath).toHaveBeenCalledWith('C:/game/save.dat', 'notepad');

			await openerOpenPath('C:/game/save.dat');
			expect(mockOpenPath.mock.calls[1]?.[0]).toBe('C:/game/save.dat');
			expect(mockOpenPath.mock.calls[1]?.[1]).toBeUndefined();
		});

		it('wraps a plugin failure into an OpenerError preserving the cause', async () => {
			const original = new Error('no associated app');
			mockOpenPath.mockRejectedValueOnce(original);

			const err = await openerOpenPath('C:/game/save.dat').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(OpenerError);
			expect((err as OpenerError).name).toBe('OpenerError');
			expect((err as OpenerError).message).toBe('openerOpenPath: failed for "C:/game/save.dat"');
			expect((err as OpenerError).cause).toBe(original);
		});
	});

	describe('openerRevealItemInDir (native only)', () => {
		it('calls the plugin revealItemInDir with the path', async () => {
			await openerRevealItemInDir('C:/game/save.dat');

			expect(mockRevealItemInDir).toHaveBeenCalledTimes(1);
			expect(mockRevealItemInDir).toHaveBeenCalledWith('C:/game/save.dat');
		});

		it('wraps a plugin failure into an OpenerError preserving the cause', async () => {
			const original = new Error('explorer failed');
			mockRevealItemInDir.mockRejectedValueOnce(original);

			const err = await openerRevealItemInDir('C:/game/save.dat').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(OpenerError);
			expect((err as OpenerError).name).toBe('OpenerError');
			expect((err as OpenerError).message).toBe('openerRevealItemInDir: failed for "C:/game/save.dat"');
			expect((err as OpenerError).cause).toBe(original);
		});
	});
});
