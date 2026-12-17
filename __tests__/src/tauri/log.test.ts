import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockIsTauri, mockTrace, mockDebug, mockInfo, mockWarn, mockError } from '../../setup.js';
import { logTrace, logDebug, logInfo, logWarn, logError, LogError } from '@tauri/log';

describe('tauri/log', () => {
	beforeEach(() => {
		// setup.js's afterEach mockReset() wipes vi.fn() implementations.
		mockIsTauri.mockReturnValue(false);
	});

	describe('web fallback (isTauri() === false)', () => {
		it('logTrace falls back to console.debug and never calls the plugin', async () => {
			const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});

			await logTrace('trace msg');

			expect(debugSpy).toHaveBeenCalledWith('trace msg');
			expect(mockTrace).not.toHaveBeenCalled();
		});

		it('logDebug falls back to console.debug', async () => {
			const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});

			await logDebug('debug msg');

			expect(debugSpy).toHaveBeenCalledWith('debug msg');
			expect(mockDebug).not.toHaveBeenCalled();
		});

		it('logInfo falls back to console.info', async () => {
			const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

			await logInfo('info msg');

			expect(infoSpy).toHaveBeenCalledWith('info msg');
			expect(mockInfo).not.toHaveBeenCalled();
		});

		it('logWarn falls back to console.warn', async () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

			await logWarn('warn msg');

			expect(warnSpy).toHaveBeenCalledWith('warn msg');
			expect(mockWarn).not.toHaveBeenCalled();
		});

		it('logError falls back to console.error', async () => {
			const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

			await logError('error msg');

			expect(errorSpy).toHaveBeenCalledWith('error msg');
			expect(mockError).not.toHaveBeenCalled();
		});

		it('wraps a throwing console fallback into a LogError preserving the cause', async () => {
			const original = new Error('console is broken');
			vi.spyOn(console, 'warn').mockImplementation(() => {
				throw original;
			});

			const err = await logWarn('oops').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(LogError);
			expect((err as LogError).name).toBe('LogError');
			expect((err as LogError).message).toBe('logWarn: failed');
			expect((err as LogError).cause).toBe(original);
		});
	});

	describe('native path (isTauri() === true)', () => {
		beforeEach(() => {
			mockIsTauri.mockReturnValue(true);
		});

		it('logTrace routes through the plugin trace function', async () => {
			const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});

			await logTrace('trace msg');

			expect(mockTrace).toHaveBeenCalledWith('trace msg');
			expect(debugSpy).not.toHaveBeenCalled();
		});

		it('logDebug routes through the plugin debug function', async () => {
			await logDebug('debug msg');

			expect(mockDebug).toHaveBeenCalledWith('debug msg');
		});

		it('logInfo routes through the plugin info function', async () => {
			await logInfo('info msg');

			expect(mockInfo).toHaveBeenCalledWith('info msg');
		});

		it('logWarn routes through the plugin warn function', async () => {
			await logWarn('warn msg');

			expect(mockWarn).toHaveBeenCalledWith('warn msg');
		});

		it('logError routes through the plugin error function', async () => {
			await logError('error msg');

			expect(mockError).toHaveBeenCalledWith('error msg');
		});

		it('wraps a plugin rejection into a LogError preserving the cause', async () => {
			const original = new Error('plugin log refused');
			mockError.mockRejectedValueOnce(original);

			const err = await logError('boom').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(LogError);
			expect((err as LogError).name).toBe('LogError');
			expect((err as LogError).message).toBe('logError: failed');
			expect((err as LogError).cause).toBe(original);
		});
	});
});
