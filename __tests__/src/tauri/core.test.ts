import { describe, it, expect, beforeEach } from 'vitest';
import { mockInvoke, mockConvertFileSrc } from '../../setup.js';
import { tauriInvoke, tauriConvertFileSrc, CoreError } from '@tauri/core';

describe('tauri/core', () => {
	beforeEach(() => {
		// setup.js's afterEach mockReset() wipes vi.fn() implementations:
		// re-establish the defaults needed by these tests on every test.
		mockInvoke.mockResolvedValue(null);
		mockConvertFileSrc.mockImplementation((filePath: string, protocol = 'asset') => `${protocol}://localhost${filePath}`);
	});

	describe('tauriInvoke', () => {
		it('forwards the command and args to invoke and returns its value', async () => {
			mockInvoke.mockResolvedValueOnce({ ok: true });

			const result = await tauriInvoke('download_assets', { version: '1.0' });

			expect(result).toEqual({ ok: true });
			expect(mockInvoke).toHaveBeenCalledTimes(1);
			expect(mockInvoke).toHaveBeenCalledWith('download_assets', { version: '1.0' }, undefined);
		});

		it('resolves to null and passes no args object when called without args', async () => {
			const result = await tauriInvoke('no_args_cmd');

			expect(result).toBeNull();
			expect(mockInvoke).toHaveBeenCalledWith('no_args_cmd', undefined, undefined);
		});

		it('forwards invoke options as the third argument', async () => {
			const options = { headers: { 'x-test': '1' } };

			await tauriInvoke('cmd', { a: 1 }, options);

			expect(mockInvoke).toHaveBeenCalledWith('cmd', { a: 1 }, options);
		});

		it('wraps a rejected command into a CoreError preserving the cause', async () => {
			const original = new Error('backend exploded');
			mockInvoke.mockRejectedValueOnce(original);

			const err = await tauriInvoke('failing_cmd', { x: 1 }).then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(CoreError);
			expect((err as CoreError).name).toBe('CoreError');
			expect((err as CoreError).message).toBe('tauriInvoke: failed to invoke "failing_cmd"');
			expect((err as CoreError).cause).toBe(original);
		});
	});

	describe('tauriConvertFileSrc', () => {
		it('converts a file path with the default "asset" protocol', () => {
			const url = tauriConvertFileSrc('/home/user/resources/bg.png');

			expect(mockConvertFileSrc).toHaveBeenCalledWith('/home/user/resources/bg.png', 'asset');
			expect(url).toBe('asset://localhost/home/user/resources/bg.png');
		});

		it('passes a custom protocol through', () => {
			const url = tauriConvertFileSrc('/tmp/file.bin', 'stream');

			expect(mockConvertFileSrc).toHaveBeenCalledWith('/tmp/file.bin', 'stream');
			expect(url).toBe('stream://localhost/tmp/file.bin');
		});

		it('wraps a synchronous conversion failure into a CoreError', () => {
			const original = new Error('invalid path');
			mockConvertFileSrc.mockImplementationOnce(() => {
				throw original;
			});

			try {
				tauriConvertFileSrc('bad');
				expect.unreachable('should have thrown');
			} catch (err) {
				const coreErr = err as CoreError;
				expect(coreErr).toBeInstanceOf(CoreError);
				expect(coreErr.name).toBe('CoreError');
				expect(coreErr.message).toBe('tauriConvertFileSrc: failed for "bad"');
				expect(coreErr.cause).toBe(original);
			}
		});
	});
});
