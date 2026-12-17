import { describe, it, expect } from 'vitest';
import { mockExit, mockRelaunch } from '../../setup.js';
import { processExit, processRelaunch, ProcessError } from '@tauri/process';

describe('tauri/process', () => {
	describe('processExit', () => {
		it('exits with code 0 by default', async () => {
			await processExit();

			expect(mockExit).toHaveBeenCalledTimes(1);
			expect(mockExit).toHaveBeenCalledWith(0);
		});

		it('forwards a custom exit code', async () => {
			await processExit(3);

			expect(mockExit).toHaveBeenCalledWith(3);
		});

		it('wraps a failed exit into a ProcessError preserving the cause', async () => {
			const original = new Error('exit refused');
			mockExit.mockRejectedValueOnce(original);

			const err = await processExit(1).then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(ProcessError);
			expect((err as ProcessError).name).toBe('ProcessError');
			expect((err as ProcessError).message).toBe('processExit: failed with code 1');
			expect((err as ProcessError).cause).toBe(original);
		});
	});

	describe('processRelaunch', () => {
		it('calls the plugin relaunch', async () => {
			await processRelaunch();

			expect(mockRelaunch).toHaveBeenCalledTimes(1);
			expect(mockRelaunch).toHaveBeenCalledWith();
		});

		it('wraps a failed relaunch into a ProcessError preserving the cause', async () => {
			const original = new Error('relaunch refused');
			mockRelaunch.mockRejectedValueOnce(original);

			const err = await processRelaunch().then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(ProcessError);
			expect((err as ProcessError).name).toBe('ProcessError');
			expect((err as ProcessError).message).toBe('processRelaunch: failed');
			expect((err as ProcessError).cause).toBe(original);
		});
	});
});
