import { describe, it, expect, beforeEach } from 'vitest';
import { mockJoin, mockAppLocalDataDir } from '../../setup.js';
import { pathJoin, pathAppLocalDataDir, PathError } from '@tauri/path';

describe('tauri/path', () => {
	beforeEach(() => {
		// setup.js's afterEach mockReset() wipes vi.fn() implementations:
		// re-establish the plugin mock defaults on every test.
		mockJoin.mockImplementation((...parts: string[]) => parts.join('/'));
		mockAppLocalDataDir.mockResolvedValue('/mock/local/data/dir');
	});

	describe('pathJoin', () => {
		it('passes all segments to join and returns the joined path', async () => {
			const result = await pathJoin('/home/user/.local', 'resources', 'images');

			expect(mockJoin).toHaveBeenCalledTimes(1);
			expect(mockJoin).toHaveBeenCalledWith('/home/user/.local', 'resources', 'images');
			expect(result).toBe('/home/user/.local/resources/images');
		});

		it('handles a single segment', async () => {
			const result = await pathJoin('only');

			expect(mockJoin).toHaveBeenCalledWith('only');
			expect(result).toBe('only');
		});

		it('handles zero segments', async () => {
			const result = await pathJoin();

			expect(mockJoin).toHaveBeenCalledWith();
			expect(result).toBe('');
		});

		it('wraps a failed join into a PathError preserving the cause', async () => {
			const original = new Error('join failed');
			mockJoin.mockRejectedValueOnce(original);

			const err = await pathJoin('a', 'b').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(PathError);
			expect((err as PathError).name).toBe('PathError');
			expect((err as PathError).message).toBe('pathJoin: failed for [a, b]');
			expect((err as PathError).cause).toBe(original);
		});
	});

	describe('pathAppLocalDataDir', () => {
		it('returns the app local data directory', async () => {
			const result = await pathAppLocalDataDir();

			expect(mockAppLocalDataDir).toHaveBeenCalledTimes(1);
			expect(mockAppLocalDataDir).toHaveBeenCalledWith();
			expect(result).toBe('/mock/local/data/dir');
		});

		it('wraps a failed resolution into a PathError preserving the cause', async () => {
			const original = new Error('no dir');
			mockAppLocalDataDir.mockRejectedValueOnce(original);

			const err = await pathAppLocalDataDir().then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(PathError);
			expect((err as PathError).name).toBe('PathError');
			expect((err as PathError).message).toBe('pathAppLocalDataDir: failed');
			expect((err as PathError).cause).toBe(original);
		});
	});
});
