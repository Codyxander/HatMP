// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockInvoke } from '../../setup.js';
import type * as keepScreenOnModule from '@tauri/keep-screen-on';

// The module holds mutable module-level state (sentinel, wantLock,
// visibilityListenerInstalled), so a fresh copy is imported before each test.
let mod: typeof keepScreenOnModule;

type ReleaseListener = () => void;

function makeSentinel() {
	const listeners: Record<string, ReleaseListener[]> = {};
	return {
		release: vi.fn().mockResolvedValue(undefined),
		addEventListener: vi.fn((type: string, listener: ReleaseListener) => {
			(listeners[type] ??= []).push(listener);
		}),
		removeEventListener: vi.fn(),
		/** Simulates the browser firing the 'release' event on the sentinel. */
		_emit(type: string) {
			for (const listener of listeners[type] ?? []) listener();
		},
	};
}

function setSentinelRequest(sentinel: ReturnType<typeof makeSentinel>) {
	// navigator.wakeLock was installed by __tests__/setup.js
	navigator.wakeLock.request = vi.fn().mockResolvedValue(sentinel) as unknown as typeof navigator.wakeLock.request;
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(async () => {
	// setup.js's afterEach mockReset() wipes vi.fn() implementations.
	mockInvoke.mockResolvedValue(undefined);
	vi.resetModules();
	mod = await import('@tauri/keep-screen-on');
});

describe('tauri/keep-screen-on', () => {
	describe('keepScreenOn', () => {
		it('requests the web wake lock and the native FLAG_KEEP_SCREEN_ON', async () => {
			const sentinel = makeSentinel();
			setSentinelRequest(sentinel);

			await mod.keepScreenOn();

			expect(navigator.wakeLock.request).toHaveBeenCalledWith('screen');
			expect(sentinel.addEventListener).toHaveBeenCalledWith('release', expect.any(Function));
			expect(mockInvoke).toHaveBeenCalledWith('plugin:keep-screen-on|acquire', undefined, undefined);
		});

		it('still resolves when the web wake lock fails, and logs a warning', async () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			navigator.wakeLock.request = vi.fn().mockRejectedValue(new Error('denied')) as unknown as typeof navigator.wakeLock.request;

			await expect(mod.keepScreenOn()).resolves.toBeUndefined();

			expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('web wake lock request failed'));
			// The native mechanism is still attempted
			expect(mockInvoke).toHaveBeenCalledWith('plugin:keep-screen-on|acquire', undefined, undefined);
		});

		it('still resolves when the native wake lock fails, and logs a warning', async () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			setSentinelRequest(makeSentinel());
			mockInvoke.mockRejectedValue(new Error('plugin missing'));

			await expect(mod.keepScreenOn()).resolves.toBeUndefined();

			expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('native wake lock request failed'));
		});

		it('resolves even when every mechanism fails', async () => {
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			navigator.wakeLock.request = vi.fn().mockRejectedValue(new Error('denied')) as unknown as typeof navigator.wakeLock.request;
			mockInvoke.mockRejectedValue(new Error('plugin missing'));

			await expect(mod.keepScreenOn()).resolves.toBeUndefined();
		});

		it('re-requests the web lock when the sentinel is released while still wanted', async () => {
			const sentinel = makeSentinel();
			setSentinelRequest(sentinel);

			await mod.keepScreenOn();
			expect(navigator.wakeLock.request).toHaveBeenCalledTimes(1);

			// The browser releases the lock (e.g. system policy)…
			sentinel._emit('release');
			await flush();

			// …and the module must re-acquire it because wantLock is still true
			expect(navigator.wakeLock.request).toHaveBeenCalledTimes(2);
		});

		it('re-requests the web lock when the page becomes visible again without a sentinel', async () => {
			const sentinel = makeSentinel();
			// First request fails, so there is no sentinel…
			navigator.wakeLock.request = vi
				.fn()
				.mockRejectedValueOnce(new Error('denied'))
				.mockResolvedValue(sentinel) as unknown as typeof navigator.wakeLock.request;
			// Earlier module copies (from previous tests) leak real
			// visibilitychange listeners on document; capture only THIS module's
			// listener instead of dispatching on document, which would fire them all.
			const visibilityListeners: Array<(event: Event) => void> = [];
			const addSpy = vi.spyOn(document, 'addEventListener').mockImplementation(((type: string, listener: (event: Event) => void) => {
				if (type === 'visibilitychange') visibilityListeners.push(listener);
			}) as typeof document.addEventListener);

			await mod.keepScreenOn();
			expect(navigator.wakeLock.request).toHaveBeenCalledTimes(1);

			// …then the page becomes visible again
			const handler = visibilityListeners.at(-1);
			if (!handler) throw new Error('no visibilitychange listener was installed');
			handler(new Event('visibilitychange'));
			await flush();
			addSpy.mockRestore();

			expect(navigator.wakeLock.request).toHaveBeenCalledTimes(2);
		});
	});

	describe('keepScreenOff', () => {
		it('releases the active web sentinel and releases the native lock', async () => {
			const sentinel = makeSentinel();
			setSentinelRequest(sentinel);

			await mod.keepScreenOn();
			await mod.keepScreenOff();

			expect(sentinel.release).toHaveBeenCalledTimes(1);
			expect(mockInvoke).toHaveBeenCalledWith('plugin:keep-screen-on|release', undefined, undefined);
		});

		it('does nothing on the web side when no sentinel is held, but still releases natively', async () => {
			await mod.keepScreenOff();

			expect(mockInvoke).toHaveBeenCalledWith('plugin:keep-screen-on|release', undefined, undefined);
		});

		it('does not re-acquire after release once keepScreenOff was called', async () => {
			const sentinel = makeSentinel();
			setSentinelRequest(sentinel);

			await mod.keepScreenOn();
			await mod.keepScreenOff();
			expect(navigator.wakeLock.request).toHaveBeenCalledTimes(1);

			sentinel._emit('release');
			await flush();

			// wantLock is false: no re-acquisition
			expect(navigator.wakeLock.request).toHaveBeenCalledTimes(1);
		});

		it('swallows and logs web release failures instead of throwing', async () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const sentinel = makeSentinel();
			sentinel.release.mockRejectedValue(new Error('already released'));
			setSentinelRequest(sentinel);

			await mod.keepScreenOn();
			await expect(mod.keepScreenOff()).resolves.toBeUndefined();

			expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('failed to release web wake lock'));
			// The native release is still attempted
			expect(mockInvoke).toHaveBeenCalledWith('plugin:keep-screen-on|release', undefined, undefined);
		});

		it('swallows and logs native release failures instead of throwing', async () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			mockInvoke.mockRejectedValue(new Error('plugin missing'));

			await expect(mod.keepScreenOff()).resolves.toBeUndefined();

			expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('failed to release native wake lock'));
		});
	});
});
