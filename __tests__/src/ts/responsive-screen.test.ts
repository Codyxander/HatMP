// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
	DEFAULT_BREAKPOINTS,
	ResponsiveUtils,
	createResponsiveManager,
	getDefaultInstance,
	resetDefaultInstance,
	hasDefaultInstance,
	type DeviceType,
} from '@ts/responsive-screen';

/**
 * ResponsiveManager detects the device class from the viewport/screen, keeps a
 * device-<type> class on <body>, and adapts containers/fonts. jsdom exposes no
 * real viewport, so innerWidth/innerHeight/screen are stubbed per test.
 */

function stubViewport(width: number, height: number, screenWidth = 1920, screenHeight = 1080): void {
	vi.stubGlobal('innerWidth', width);
	vi.stubGlobal('innerHeight', height);
	vi.stubGlobal('screen', { width: screenWidth, height: screenHeight });
}

beforeEach(() => {
	// Default: 1280x800 viewport on a 1920x1080 screen → "desktop".
	stubViewport(1280, 800);
	document.body.className = '';
	document.body.innerHTML = '';
	document.documentElement.style.cssText = '';
});

afterEach(() => {
	resetDefaultInstance(true);
	document.body.className = '';
	document.body.innerHTML = '';
	document.documentElement.style.cssText = '';
});

describe('DEFAULT_BREAKPOINTS', () => {
	it('matches the documented device ranges', () => {
		expect(DEFAULT_BREAKPOINTS).toEqual({
			mobile: 768,
			laptop: 1280,
			desktop: 1920,
			ultrawide: 2560,
			wide: 3440,
		});
	});
});

describe('ResponsiveManager — device detection', () => {
	it('detects the initial device and tags <body>', () => {
		const manager = createResponsiveManager();
		expect(manager.getDevice()).toBe('desktop');
		expect(document.body.classList.contains('device-desktop')).toBe(true);
	});

	it('detects mobile from the physical screen size', () => {
		stubViewport(400, 800, 400, 800);
		const manager = createResponsiveManager();
		expect(manager.getDevice()).toBe('mobile');
		expect(manager.isMobile()).toBe(true);
	});

	it('re-tags <body> when the device changes', () => {
		const manager = createResponsiveManager(); // desktop
		stubViewport(1024, 800); // < laptop(1280) → laptop
		manager.detectDevice();
		expect(manager.getDevice()).toBe('laptop');
		expect(document.body.classList.contains('device-desktop')).toBe(false);
		expect(document.body.classList.contains('device-laptop')).toBe(true);
	});

	it('supports custom breakpoints', () => {
		stubViewport(900, 600, 900, 600);
		const manager = createResponsiveManager({ breakpoints: { mobile: 400 } });
		// Screen min side 600 is no longer "mobile" with the custom breakpoint.
		expect(manager.getDevice()).toBe('laptop');
	});

	it('honours the wide range (>= wide breakpoint → wide, else ultrawide)', () => {
		stubViewport(2560, 1000, 2560, 1080);
		expect(createResponsiveManager().getDevice()).toBe('ultrawide');
		stubViewport(3440, 1000, 3440, 1080);
		expect(createResponsiveManager().getDevice()).toBe('wide');
	});
});

describe('ResponsiveManager — callbacks', () => {
	it('fires on() callbacks when the device changes', () => {
		const manager = createResponsiveManager();
		const callback = vi.fn();
		manager.on('laptop', callback);

		stubViewport(1024, 800);
		manager.detectDevice();

		expect(callback).toHaveBeenCalledOnce();
		const payload = callback.mock.calls[0]?.[0];
		expect(payload).toMatchObject({ currentDevice: 'laptop', oldDevice: 'desktop', newDevice: 'laptop' });
		expect(payload.width).toBe(1024);
		expect(payload.height).toBe(800);
	});

	it('does not fire on() callbacks when the device stays the same', () => {
		const manager = createResponsiveManager();
		const callback = vi.fn();
		manager.on('desktop', callback);
		manager.detectDevice();
		expect(callback).not.toHaveBeenCalled();
	});

	it('off() stops the callback', () => {
		const manager = createResponsiveManager();
		const callback = vi.fn();
		manager.on('laptop', callback);
		manager.off('laptop', callback);

		stubViewport(1024, 800);
		manager.detectDevice();
		expect(callback).not.toHaveBeenCalled();
	});

	it('on() with a non-function logs an error and does nothing', () => {
		const manager = createResponsiveManager();
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		// @ts-expect-error — runtime guard under test
		manager.on('desktop', 'not a function');
		expect(errorSpy).toHaveBeenCalledOnce();
	});

	it('on() with an unknown device type logs a warning', () => {
		const manager = createResponsiveManager();
		const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
		manager.on('toaster' as DeviceType, () => {});
		expect(warnSpy).toHaveBeenCalledOnce();
	});

	it('executeCallbacks() isolates a failing callback', () => {
		const manager = createResponsiveManager();
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const after = vi.fn();
		manager.on('desktop', () => {
			throw new Error('callback bug');
		});
		manager.on('desktop', after);

		manager.executeCallbacks('desktop');
		expect(errorSpy).toHaveBeenCalledOnce();
		expect(after).toHaveBeenCalledOnce();
	});

	it('destroy() clears all callbacks', () => {
		const manager = createResponsiveManager();
		const callback = vi.fn();
		manager.on('desktop', callback);
		manager.destroy();
		manager.executeCallbacks('desktop');
		expect(callback).not.toHaveBeenCalled();
	});
});

describe('ResponsiveManager — resize debounce', () => {
	it('collapses a resize burst into one trailing detection', () => {
		vi.useFakeTimers();
		try {
			const manager = createResponsiveManager();
			const callback = vi.fn();
			manager.on('laptop', callback);

			stubViewport(1024, 800);
			window.dispatchEvent(new Event('resize'));
			window.dispatchEvent(new Event('resize'));
			vi.advanceTimersByTime(149);
			expect(callback).not.toHaveBeenCalled();
			vi.advanceTimersByTime(1);
			expect(callback).toHaveBeenCalledOnce();
		} finally {
			vi.useRealTimers();
		}
	});

	it('detects immediately on orientationchange (no debounce)', () => {
		const manager = createResponsiveManager();
		const callback = vi.fn();
		manager.on('laptop', callback);

		stubViewport(1024, 800);
		window.dispatchEvent(new Event('orientationchange'));
		expect(callback).toHaveBeenCalledOnce();
	});

	it('destroy() cancels the pending debounced resize', () => {
		vi.useFakeTimers();
		try {
			const manager = createResponsiveManager();
			const callback = vi.fn();
			manager.on('laptop', callback);

			stubViewport(1024, 800);
			window.dispatchEvent(new Event('resize'));
			manager.destroy();
			vi.advanceTimersByTime(1000);
			expect(callback).not.toHaveBeenCalled();

			// Listeners are gone too: a further resize does nothing.
			window.dispatchEvent(new Event('resize'));
			vi.advanceTimersByTime(1000);
			expect(callback).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('ResponsiveManager — viewport helpers', () => {
	it('getViewport() reports size and orientation', () => {
		const manager = createResponsiveManager();
		expect(manager.getViewport()).toEqual({ width: 1280, height: 800, orientation: 'landscape' });

		stubViewport(400, 800, 400, 800);
		expect(manager.getViewport()).toEqual({ width: 400, height: 800, orientation: 'portrait' });
	});

	it('isPortrait() compares height over width', () => {
		const manager = createResponsiveManager();
		expect(manager.isPortrait()).toBe(false);
		stubViewport(390, 844, 390, 844);
		expect(manager.isPortrait()).toBe(true);
	});

	it('getOptimalRatio() is width over height', () => {
		const manager = createResponsiveManager();
		expect(manager.getOptimalRatio()).toBeCloseTo(1280 / 800);
	});
});

describe('ResponsiveManager — adaptFontSize', () => {
	it('scales the base size by device (desktop × 1)', () => {
		createResponsiveManager().adaptFontSize(20);
		expect(document.documentElement.style.fontSize).toBe('20px');
	});

	it('scales down on mobile (× 0.75)', () => {
		stubViewport(400, 800, 400, 800);
		createResponsiveManager().adaptFontSize(20);
		expect(document.documentElement.style.fontSize).toBe('15px');
	});

	it('scales up on wide screens (× 1.3 beyond the ultrawide breakpoint)', () => {
		stubViewport(2600, 1000, 2600, 1080);
		createResponsiveManager().adaptFontSize(20);
		expect(document.documentElement.style.fontSize).toBe('26px');
	});

	it('falls back to 16px on invalid input and logs an error', () => {
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		createResponsiveManager().adaptFontSize(-5);
		expect(errorSpy).toHaveBeenCalledOnce();
		expect(document.documentElement.style.fontSize).toBe('16px');
	});
});

describe('ResponsiveManager — adaptContainerToRatio', () => {
	it('fits a 16:9 container in the viewport (contain by default)', () => {
		const container = document.createElement('div');
		const result = createResponsiveManager().adaptContainerToRatio(container);
		// 1280x800 is wider than 16:9 → height-bound.
		expect(result).toEqual({ width: 1280, height: 720, ratio: 16 / 9 });
		expect(container.style.width).toBe('1280px');
		expect(container.style.height).toBe('720px');
		expect(container.style.transform).toBe('translate(-50%, -50%)');
	});

	it('fills the viewport in fill mode without centering when asked', () => {
		const container = document.createElement('div');
		const result = createResponsiveManager().adaptContainerToRatio(container, {
			mode: 'fill',
			center: false,
		});
		expect(result).toEqual({ width: 1280, height: 800, ratio: 1.6 });
		expect(container.style.transform).toBe('');
	});

	it('supports a custom ratio (cover)', () => {
		const container = document.createElement('div');
		const result = createResponsiveManager().adaptContainerToRatio(container, {
			ratio: 1,
			mode: 'cover',
		});
		// cover: fills the viewport, cropping the other axis.
		expect(result?.width).toBe(1280);
		expect(result?.height).toBe(1280);
	});

	it('accepts a selector string', () => {
		const container = document.createElement('div');
		container.id = 'stage';
		document.body.appendChild(container);
		const result = createResponsiveManager().adaptContainerToRatio('#stage');
		expect(result?.width).toBe(1280);
		expect(container.style.width).toBe('1280px');
	});

	it('returns null for a missing element (null / unknown selector / invalid selector)', () => {
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const manager = createResponsiveManager();
		expect(manager.adaptContainerToRatio(null)).toBeNull();
		expect(manager.adaptContainerToRatio('#nope')).toBeNull();
		expect(manager.adaptContainerToRatio('>>>bad')).toBeNull();
		expect(errorSpy).toHaveBeenCalledTimes(3);
	});

	it('returns null when the viewport has a zero dimension', () => {
		const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
		stubViewport(0, 800);
		const manager = createResponsiveManager();
		expect(manager.adaptContainerToRatio(document.createElement('div'))).toBeNull();
		expect(warnSpy).toHaveBeenCalledOnce();
	});
});

describe('ResponsiveManager — enforceLandscape', () => {
	it('creates the overlay on a portrait mobile device and shows it', () => {
		stubViewport(390, 844, 390, 844);
		const manager = createResponsiveManager();

		manager.enforceLandscape({ showWarning: true, message: 'Rotate!' });
		const overlay = document.getElementById('landscape-warning');
		expect(overlay).not.toBeNull();
		expect(overlay?.getAttribute('role')).toBe('alert');
		// The message goes through textContent, never markup parsing.
		expect(overlay?.querySelector('strong')?.textContent).toBe('Rotate!');
		expect(overlay?.style.display).toBe('flex');
	});

	it('keeps the overlay hidden on a landscape mobile device', () => {
		stubViewport(844, 390, 844, 390);
		const manager = createResponsiveManager();
		manager.enforceLandscape({ showWarning: true });
		expect(document.getElementById('landscape-warning')?.style.display).toBe('none');
	});

	it('does not create an overlay when the warning is disabled', () => {
		stubViewport(390, 844, 390, 844);
		createResponsiveManager().enforceLandscape({ showWarning: false });
		expect(document.getElementById('landscape-warning')).toBeNull();
	});

	it('reuses the existing overlay and updates its message', () => {
		stubViewport(390, 844, 390, 844);
		const manager = createResponsiveManager();
		manager.enforceLandscape({ showWarning: true, message: 'First' });
		manager.enforceLandscape({ showWarning: true, message: 'Second' });
		expect(document.querySelectorAll('#landscape-warning')).toHaveLength(1);
		expect(document.querySelector('#landscape-warning strong')?.textContent).toBe('Second');
	});

	it('hides a previously shown overlay when the warning gets disabled', () => {
		stubViewport(390, 844, 390, 844);
		const manager = createResponsiveManager();
		manager.enforceLandscape({ showWarning: true });
		manager.enforceLandscape({ showWarning: false });
		expect(document.getElementById('landscape-warning')?.style.display).toBe('none');
	});

	it('destroy() removes the overlay', () => {
		stubViewport(390, 844, 390, 844);
		const manager = createResponsiveManager();
		manager.enforceLandscape({ showWarning: true });
		manager.destroy();
		expect(document.getElementById('landscape-warning')).toBeNull();
	});
});

describe('ResponsiveUtils', () => {
	it('showOnDevice() toggles display for the matching device', () => {
		const manager = createResponsiveManager(); // desktop
		const shown = document.createElement('div');
		const hidden = document.createElement('div');

		ResponsiveUtils.showOnDevice(shown, ['desktop'], manager);
		ResponsiveUtils.showOnDevice(hidden, ['mobile'], manager);

		expect(shown.style.display).toBe('');
		expect(hidden.style.display).toBe('none');
	});

	it('showOnDevice() logs an error for a missing element', () => {
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		ResponsiveUtils.showOnDevice(null, ['desktop']);
		expect(errorSpy).toHaveBeenCalledOnce();
	});

	it('loadResponsiveImage() picks the device source, falling back to desktop', () => {
		const manager = createResponsiveManager(); // desktop
		const img = document.createElement('img');

		ResponsiveUtils.loadResponsiveImage(img, { desktop: 'd.png', mobile: 'm.png' }, manager);
		expect(img.getAttribute('src')).toBe('d.png');

		stubViewport(400, 800, 400, 800);
		const mobileManager = createResponsiveManager();
		ResponsiveUtils.loadResponsiveImage(img, { desktop: 'd.png', mobile: 'm.png' }, mobileManager);
		expect(img.getAttribute('src')).toBe('m.png');
	});

	it('loadResponsiveImage() leaves src untouched when no source matches', () => {
		const manager = createResponsiveManager();
		const img = document.createElement('img');
		ResponsiveUtils.loadResponsiveImage(img, { mobile: 'm.png' }, manager);
		expect(img.hasAttribute('src')).toBe(false);
	});

	it('adaptGrid() applies the device column count with a desktop fallback', () => {
		const manager = createResponsiveManager(); // desktop
		const grid = document.createElement('div');

		ResponsiveUtils.adaptGrid(grid, { desktop: 4 }, manager);
		expect(grid.style.gridTemplateColumns).toBe('repeat(4, 1fr)');

		ResponsiveUtils.adaptGrid(grid, { mobile: 2 }, manager);
		expect(grid.style.gridTemplateColumns).toBe('repeat(3, 1fr)'); // DEFAULT_GRID_COLUMNS
	});
});

describe('default instance (singleton)', () => {
	it('getDefaultInstance() lazily creates one shared manager', () => {
		expect(hasDefaultInstance()).toBe(false);
		const first = getDefaultInstance();
		expect(hasDefaultInstance()).toBe(true);
		expect(getDefaultInstance()).toBe(first);
	});

	it('createResponsiveManager() does not touch the singleton', () => {
		createResponsiveManager();
		expect(hasDefaultInstance()).toBe(false);
	});

	it('resetDefaultInstance() destroys and clears the singleton', () => {
		const manager = getDefaultInstance();
		const destroySpy = vi.spyOn(manager, 'destroy');
		resetDefaultInstance();
		expect(destroySpy).toHaveBeenCalledOnce();
		expect(hasDefaultInstance()).toBe(false);
	});

	it('resetDefaultInstance(false) clears without destroying', () => {
		const manager = getDefaultInstance();
		const destroySpy = vi.spyOn(manager, 'destroy');
		resetDefaultInstance(false);
		expect(destroySpy).not.toHaveBeenCalled();
		expect(hasDefaultInstance()).toBe(false);
	});

	it('resetDefaultInstance() is safe when there is no instance', () => {
		expect(() => resetDefaultInstance()).not.toThrow();
	});
});
