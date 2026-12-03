// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BREAKPOINTS,
  ResponsiveManager,
  ResponsiveUtils,
  createResponsiveManager,
  getDefaultInstance,
  hasDefaultInstance,
  resetDefaultInstance,
  type DeviceType,
} from '../../src/ts/responsive-screen.ts';

interface Size {
  width: number;
  height: number;
}

const PHONE_SHORT = 390;
const PHONE_LONG = 844;
const LAPTOP_WIDTH = 1100;
const LAPTOP_HEIGHT = 700;
const DESKTOP_WIDTH = 1600;
const DESKTOP_HEIGHT = 900;
const ULTRAWIDE_WIDTH = 2400;
const ULTRAWIDE_HEIGHT = 1000;
const WIDE_WIDTH = 3600;
const WIDE_HEIGHT = 1200;
const SQUARE_SIDE = 1000;

const PHONE: Size = { width: PHONE_SHORT, height: PHONE_LONG };
const PHONE_LANDSCAPE: Size = { width: PHONE_LONG, height: PHONE_SHORT };
const LAPTOP: Size = { width: LAPTOP_WIDTH, height: LAPTOP_HEIGHT };
const DESKTOP: Size = { width: DESKTOP_WIDTH, height: DESKTOP_HEIGHT };
const ULTRAWIDE: Size = { width: ULTRAWIDE_WIDTH, height: ULTRAWIDE_HEIGHT };
const WIDE: Size = { width: WIDE_WIDTH, height: WIDE_HEIGHT };
const SQUARE: Size = { width: SQUARE_SIDE, height: SQUARE_SIDE };
const DEBOUNCE_MS = 150;
const BASE_FONT = 16;
const FONT_MOBILE = 12;
const FONT_LAPTOP = 12.8;
const FONT_DESKTOP = 16;
const FONT_ULTRAWIDE = 18.4;
const FONT_WIDE = 20.8;
const SCALED_FONT = {
  mobile: FONT_MOBILE,
  laptop: FONT_LAPTOP,
  desktop: FONT_DESKTOP,
  ultrawide: FONT_ULTRAWIDE,
  wide: FONT_WIDE,
};
const TOUCH_POINTS = 5;
const RATIO_WIDTH = 16;
const RATIO_HEIGHT = 9;
const SIXTEEN_NINTHS = RATIO_WIDTH / RATIO_HEIGHT;
const TWO_CALLS = 2;
const THREE_CALLS = 3;
const FOUR_CALLS = 4;

const managers: ResponsiveManager[] = [];

/** Pretends the browser window and the physical screen have this size. */
function setViewport(window: Size, screenSize: Size = window): void {
  Object.defineProperty(globalThis, 'innerWidth', { value: window.width, configurable: true });
  Object.defineProperty(globalThis, 'innerHeight', { value: window.height, configurable: true });
  Object.defineProperty(globalThis.screen, 'width', { value: screenSize.width, configurable: true });
  Object.defineProperty(globalThis.screen, 'height', { value: screenSize.height, configurable: true });
}

function create(options?: ConstructorParameters<typeof ResponsiveManager>[0]): ResponsiveManager {
  const manager = new ResponsiveManager(options);
  managers.push(manager);
  return manager;
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.className = '';
  document.body.replaceChildren();
  document.documentElement.removeAttribute('style');
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0)', maxTouchPoints: 0 });
  setViewport(DESKTOP);
});

afterEach(() => {
  managers.splice(0).forEach((manager) => manager.destroy());
  resetDefaultInstance();
  vi.useRealTimers();
});

describe('device detection', () => {
  it.each([
    { name: 'a phone', size: PHONE, expected: 'mobile' },
    { name: 'a small laptop window', size: LAPTOP, screen: DESKTOP, expected: 'laptop' },
    { name: 'a desktop window', size: DESKTOP, expected: 'desktop' },
    { name: 'an ultrawide window', size: ULTRAWIDE, expected: 'ultrawide' },
    { name: 'a very wide window', size: WIDE, expected: 'wide' },
  ] as Array<{ name: string; size: Size; screen?: Size; expected: DeviceType }>)(
    'detects $name as $expected',
    ({ size, screen, expected }) => {
      setViewport(size, screen);
      const manager = create();
      expect(manager.getDevice()).toBe(expected);
      expect(manager.isMobile()).toBe(expected === 'mobile');
      expect(document.body.classList.contains(`device-${expected}`)).toBe(true);
    },
  );

  it('judges mobile by the physical screen, not by the window size', () => {
    setViewport(PHONE_LANDSCAPE, PHONE);
    expect(create().getDevice()).toBe('mobile');
  });

  it('honours custom breakpoints', () => {
    setViewport(ULTRAWIDE);
    expect(create().getDevice()).toBe('ultrawide');
    const manager = create({ breakpoints: { wide: DEFAULT_BREAKPOINTS.desktop } });
    expect(manager.getDevice()).toBe('wide');
  });

  it('marks Apple devices, including iPadOS reporting as a Mac', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17)', maxTouchPoints: TOUCH_POINTS });
    create();
    expect(document.body.classList.contains('device-apple')).toBe(true);
    document.body.className = '';
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', maxTouchPoints: TOUCH_POINTS });
    create();
    expect(document.body.classList.contains('device-apple')).toBe(true);
  });

  it('does not mark a real Mac (no touch) or a PC as Apple', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', maxTouchPoints: 0 });
    create();
    expect(document.body.classList.contains('device-apple')).toBe(false);
  });

  it('swaps the body class when the window is resized, after the debounce', () => {
    const manager = create();
    setViewport(WIDE);
    globalThis.dispatchEvent(new Event('resize'));
    expect(manager.getDevice()).toBe('desktop');
    vi.advanceTimersByTime(DEBOUNCE_MS);
    expect(manager.getDevice()).toBe('wide');
    expect(document.body.classList.contains('device-desktop')).toBe(false);
    expect(document.body.classList.contains('device-wide')).toBe(true);
  });

  it('re-detects at once on orientation change', () => {
    const manager = create();
    setViewport(LAPTOP, DESKTOP);
    globalThis.dispatchEvent(new Event('orientationchange'));
    expect(manager.getDevice()).toBe('laptop');
  });
});

describe('device callbacks', () => {
  it('calls the callbacks of a device when the window switches to it', () => {
    const manager = create();
    const onWide = vi.fn();
    const onDesktop = vi.fn();
    manager.on('wide', onWide);
    manager.on('desktop', onDesktop);
    setViewport(WIDE);
    manager.detectDevice();
    expect(onWide).toHaveBeenCalledWith({
      width: WIDE.width,
      height: WIDE.height,
      currentDevice: 'wide',
      oldDevice: 'desktop',
      newDevice: 'wide',
    });
    expect(onDesktop).not.toHaveBeenCalled();
  });

  it('does not repeat a callback while the device stays the same', () => {
    const manager = create();
    const onChange = vi.fn();
    manager.on('desktop', onChange);
    manager.detectDevice();
    manager.detectDevice();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('removes a callback with off()', () => {
    const manager = create();
    const callback = vi.fn();
    manager.on('wide', callback);
    manager.off('wide', callback);
    manager.off('wide', callback);
    setViewport(WIDE);
    manager.detectDevice();
    expect(callback).not.toHaveBeenCalled();
  });

  it('rejects anything that is not a function, or an unknown device', () => {
    const manager = create();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    manager.on('desktop', 'nope' as unknown as () => void);
    manager.off('desktop', 'nope' as unknown as () => void);
    expect(error).toHaveBeenCalledTimes(TWO_CALLS);
    manager.on('tablet' as DeviceType, vi.fn());
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Unknown device type: tablet'));
    expect(() => manager.off('tablet' as DeviceType, vi.fn())).not.toThrow();
  });

  it('keeps calling the other callbacks when one throws', () => {
    const manager = create();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const after = vi.fn();
    manager.on('desktop', () => {
      throw new Error('bad callback');
    });
    manager.on('desktop', after);
    manager.executeCallbacks('desktop');
    expect(after).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledWith('Callback error:', expect.any(Error));
  });

  it('logs device changes only in debug mode', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    create();
    expect(log).not.toHaveBeenCalled();
    create({ debug: true });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('none -> desktop'));
  });
});

describe('viewport helpers', () => {
  it('reports size, orientation and aspect ratio', () => {
    const manager = create();
    expect(manager.getViewport()).toEqual({ width: DESKTOP.width, height: DESKTOP.height, orientation: 'landscape' });
    expect(manager.getOptimalRatio()).toBeCloseTo(SIXTEEN_NINTHS);
    expect(manager.isPortrait()).toBe(false);
    setViewport(PHONE);
    expect(manager.getViewport().orientation).toBe('portrait');
    expect(manager.isPortrait()).toBe(true);
  });
});

describe('adaptFontSize', () => {
  it.each([
    { device: 'mobile', size: PHONE },
    { device: 'laptop', size: LAPTOP },
    { device: 'desktop', size: DESKTOP },
    { device: 'ultrawide', size: ULTRAWIDE },
    { device: 'wide', size: WIDE },
  ] as Array<{ device: keyof typeof SCALED_FONT; size: Size }>)('scales the root font for $device', ({ device, size }) => {
    setViewport(size, device === 'laptop' ? DESKTOP : size);
    const manager = create();
    manager.adaptFontSize(BASE_FONT);
    expect(document.documentElement.style.fontSize).toBe(`${SCALED_FONT[device]}px`);
  });

  it('falls back to 16px for an invalid size, with an error', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const manager = create();
    manager.adaptFontSize(-1);
    manager.adaptFontSize(Number.NaN);
    expect(document.documentElement.style.fontSize).toBe(`${BASE_FONT}px`);
    expect(error).toHaveBeenCalledTimes(TWO_CALLS);
  });
});

describe('adaptContainerToRatio', () => {
  function container(): HTMLElement {
    const element = document.createElement('div');
    element.id = 'game-box';
    document.body.appendChild(element);
    return element;
  }

  it('fits a 16:9 box inside the window (contain) and centres it', () => {
    setViewport(SQUARE);
    const element = container();
    const result = create().adaptContainerToRatio(element);
    expect(result).toEqual({ width: SQUARE.width, height: Math.round(SQUARE.width / SIXTEEN_NINTHS), ratio: expect.closeTo(SIXTEEN_NINTHS, 1) });
    expect(element.style.width).toBe(`${SQUARE.width}px`);
    expect(element.style.transform).toBe('translate(-50%, -50%)');
  });

  it('covers the window with mode "cover", and uses the whole window with "fill"', () => {
    setViewport(SQUARE);
    const manager = create();
    expect(manager.adaptContainerToRatio(container(), { mode: 'cover' })).toMatchObject({
      width: Math.round(SQUARE.height * SIXTEEN_NINTHS),
      height: SQUARE.height,
    });
    expect(manager.adaptContainerToRatio(container(), { mode: 'fill' })).toMatchObject(SQUARE);
  });

  it('limits the height when the window is wider than the target ratio', () => {
    setViewport(WIDE);
    expect(create().adaptContainerToRatio(container(), { ratio: 1 })).toMatchObject({
      width: WIDE.height,
      height: WIDE.height,
    });
  });

  it('can leave the container uncentred and accept a selector', () => {
    const element = container();
    create().adaptContainerToRatio('#game-box', { center: false });
    expect(element.style.transform).toBe('');
  });

  it('returns null, with an error, for a missing container or selector', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const manager = create();
    expect(manager.adaptContainerToRatio(null)).toBeNull();
    expect(manager.adaptContainerToRatio('#nope')).toBeNull();
    expect(manager.adaptContainerToRatio('###')).toBeNull();
    expect(error).toHaveBeenCalledTimes(THREE_CALLS);
  });

  it('returns null, with a warning, when the window has no size', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    setViewport({ width: 0, height: SQUARE_SIDE });
    expect(create().adaptContainerToRatio(container())).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('zero dimensions'));
  });
});

describe('enforceLandscape', () => {
  const overlay = (): HTMLElement | null => document.getElementById('landscape-warning');

  it('shows the rotate message on a phone held upright', () => {
    setViewport(PHONE);
    create().enforceLandscape({ showWarning: true });
    expect(overlay()?.getAttribute('role')).toBe('alert');
    expect(overlay()?.textContent).toBe('Please rotate your device to landscape mode.');
    expect(overlay()?.style.display).toBe('flex');
  });

  it('hides the message when the phone is turned sideways, and shows it again upright', () => {
    setViewport(PHONE);
    const manager = create();
    manager.enforceLandscape({ showWarning: true });
    setViewport(PHONE_LANDSCAPE, PHONE);
    manager.detectDevice();
    expect(overlay()?.style.display).toBe('none');
    setViewport(PHONE);
    manager.detectDevice();
    expect(overlay()?.style.display).toBe('flex');
  });

  it('uses a custom message and reuses the existing overlay', () => {
    setViewport(PHONE);
    const manager = create();
    manager.enforceLandscape({ showWarning: true, message: 'Turn it!' });
    manager.enforceLandscape({ showWarning: true, message: 'Turn it again!' });
    expect(document.querySelectorAll('#landscape-warning')).toHaveLength(1);
    expect(overlay()?.textContent).toBe('Turn it again!');
  });

  it('does nothing on a desktop, or when the warning is off', () => {
    create().enforceLandscape({ showWarning: true });
    expect(overlay()).toBeNull();
    setViewport(PHONE);
    create().enforceLandscape();
    expect(overlay()).toBeNull();
  });

  it('is removed by destroy()', () => {
    setViewport(PHONE);
    const manager = create();
    manager.enforceLandscape({ showWarning: true });
    manager.destroy();
    expect(overlay()).toBeNull();
  });
});

describe('destroy', () => {
  it('stops listening to the window and forgets the callbacks', () => {
    const manager = create();
    const callback = vi.fn();
    manager.on('wide', callback);
    manager.destroy();
    setViewport(WIDE);
    globalThis.dispatchEvent(new Event('resize'));
    globalThis.dispatchEvent(new Event('orientationchange'));
    vi.advanceTimersByTime(DEBOUNCE_MS);
    expect(manager.getDevice()).toBe('desktop');
    expect(callback).not.toHaveBeenCalled();
  });
});

describe('ResponsiveUtils', () => {
  function managerFor(size: Size, screenSize?: Size): ResponsiveManager {
    setViewport(size, screenSize);
    return create();
  }

  it('shows an element only on the listed devices', () => {
    const element = document.createElement('div');
    const manager = managerFor(PHONE);
    ResponsiveUtils.showOnDevice(element, ['mobile'], manager);
    expect(element.style.display).toBe('');
    ResponsiveUtils.showOnDevice(element, ['desktop', 'wide'], manager);
    expect(element.style.display).toBe('none');
  });

  it('reports invalid arguments instead of throwing', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const manager = managerFor(DESKTOP);
    ResponsiveUtils.showOnDevice(null, ['mobile'], manager);
    ResponsiveUtils.showOnDevice(document.createElement('div'), 'mobile' as unknown as DeviceType[], manager);
    ResponsiveUtils.loadResponsiveImage(null, {}, manager);
    ResponsiveUtils.adaptGrid(null, {}, manager);
    expect(error).toHaveBeenCalledTimes(FOUR_CALLS);
  });

  it('picks the image for the device, else the desktop one', () => {
    const img = document.createElement('img');
    const manager = managerFor(PHONE);
    ResponsiveUtils.loadResponsiveImage(img, { mobile: 'm.png', desktop: 'd.png' }, manager);
    expect(img.getAttribute('src')).toBe('m.png');
    ResponsiveUtils.loadResponsiveImage(img, { desktop: 'd.png' }, manager);
    expect(img.getAttribute('src')).toBe('d.png');
    ResponsiveUtils.loadResponsiveImage(img, {}, manager);
    expect(img.getAttribute('src')).toBe('d.png');
  });

  it('sets the grid columns for the device, with a default of 3', () => {
    const grid = document.createElement('div');
    const manager = managerFor(PHONE);
    ResponsiveUtils.adaptGrid(grid, { mobile: 1, desktop: 4 }, manager);
    expect(grid.style.getPropertyValue('grid-template-columns')).toBe('repeat(1, 1fr)');
    ResponsiveUtils.adaptGrid(grid, { desktop: 4 }, manager);
    expect(grid.style.getPropertyValue('grid-template-columns')).toBe('repeat(4, 1fr)');
    ResponsiveUtils.adaptGrid(grid, {}, manager);
    expect(grid.style.getPropertyValue('grid-template-columns')).toBe('repeat(3, 1fr)');
  });

  it('uses the shared instance when none is given', () => {
    const element = document.createElement('div');
    setViewport(PHONE);
    ResponsiveUtils.showOnDevice(element, ['mobile']);
    expect(element.style.display).toBe('');
    expect(hasDefaultInstance()).toBe(true);
  });
});

describe('shared instance', () => {
  it('is created once, on demand, and can be reset', () => {
    expect(hasDefaultInstance()).toBe(false);
    const first = getDefaultInstance();
    expect(getDefaultInstance()).toBe(first);
    resetDefaultInstance(false);
    expect(hasDefaultInstance()).toBe(false);
    first.destroy();
  });

  it('createResponsiveManager builds an independent manager', () => {
    const manager = createResponsiveManager();
    managers.push(manager);
    expect(manager).toBeInstanceOf(ResponsiveManager);
    expect(hasDefaultInstance()).toBe(false);
  });
});
