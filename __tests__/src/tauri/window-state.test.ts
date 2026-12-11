import { describe, it, expect, beforeEach, type Mock } from 'vitest';
import {
	mockIsTauri,
	mockPlatform,
	mockRestoreStateCurrent,
	mockSaveWindowState,
	StateFlags,
} from '../../setup.js';
import {
	hasWindowState,
	windowStateRestore,
	windowStateSave,
	StateFlags as ExportedStateFlags,
	WindowStateError,
} from '@tauri/window-state';

/** Signature shared by both wrappers under test. */
type Wrapper = (flags?: number) => Promise<void>;

/**
 * Both wrappers pair up everywhere: [label, wrapper, plugin mock, error message].
 * Casts keep the union of the two mock types usable inside it.each.
 */
const WRAPPERS: Array<[string, Wrapper, Mock, string]> = [
	['windowStateRestore', windowStateRestore as Wrapper, mockRestoreStateCurrent as unknown as Mock, 'windowStateRestore: failed'],
	['windowStateSave', windowStateSave as Wrapper, mockSaveWindowState as unknown as Mock, 'windowStateSave: failed'],
];

describe('tauri/window-state', () => {
	beforeEach(() => {
		// setup.js's afterEach mockReset() wipes vi.fn() implementations:
		// re-establish the plugin mock defaults on every test.
		mockIsTauri.mockReturnValue(false);
		mockPlatform.mockReturnValue('windows');
	});

	it('re-exports the StateFlags enum from the plugin', () => {
		expect(ExportedStateFlags).toBe(StateFlags);
		expect(ExportedStateFlags.ALL).toBe(63);
		expect(ExportedStateFlags.SIZE | ExportedStateFlags.POSITION).toBe(3);
	});

	describe('hasWindowState', () => {
		it('is true on a desktop Tauri build (Windows)', () => {
			mockIsTauri.mockReturnValue(true);
			mockPlatform.mockReturnValue('windows');

			expect(hasWindowState()).toBe(true);
		});

		it.each([
			['in a plain browser tab (isTauri() === false)', false, 'windows'],
			['on Android even on native (no window-state plugin)', true, 'android'],
		])('is false %s', (_label, isTauri, platform) => {
			mockIsTauri.mockReturnValue(isTauri);
			mockPlatform.mockReturnValue(platform);

			expect(hasWindowState()).toBe(false);
		});
	});

	describe('web / mobile no-op path', () => {
		it.each(WRAPPERS)('%s does nothing outside a desktop Tauri build', async (_name, wrapper, pluginMock) => {
			for (const [isTauri, platform, flags] of [
				[false, 'windows', undefined],
				[true, 'android', StateFlags.SIZE],
			] as const) {
				mockIsTauri.mockReturnValue(isTauri);
				mockPlatform.mockReturnValue(platform);

				await wrapper(flags);

				expect(pluginMock).not.toHaveBeenCalled();
			}
		});
	});

	describe('desktop native path (Windows)', () => {
		beforeEach(() => {
			mockIsTauri.mockReturnValue(true);
			mockPlatform.mockReturnValue('windows');
		});

		it.each(WRAPPERS)('%s defaults to StateFlags.ALL', async (_name, wrapper, pluginMock) => {
			await wrapper();

			expect(pluginMock).toHaveBeenCalledTimes(1);
			expect(pluginMock).toHaveBeenCalledWith(StateFlags.ALL);
		});

		it.each(WRAPPERS)('%s forwards a custom flags bitmask', async (_name, wrapper, pluginMock) => {
			const flags = StateFlags.SIZE | StateFlags.POSITION | StateFlags.MAXIMIZED;

			await wrapper(flags);

			expect(pluginMock).toHaveBeenCalledWith(flags);
		});

		it.each(WRAPPERS)('%s wraps a plugin failure into a WindowStateError preserving the cause', async (_name, wrapper, pluginMock, message) => {
			const original = new Error('refused');
			pluginMock.mockRejectedValueOnce(original);

			const err = await wrapper(StateFlags.ALL).then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			) as WindowStateError;

			expect(err).toBeInstanceOf(WindowStateError);
			expect(err.name).toBe('WindowStateError');
			expect(err.message).toBe(message);
			expect(err.cause).toBe(original);
		});
	});
});
