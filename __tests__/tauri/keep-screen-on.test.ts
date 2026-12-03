// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';

type KeepScreenOn = typeof import('../../src/tauri/keep-screen-on.ts');

interface FakeSentinel {
  release: ReturnType<typeof vi.fn>;
  addEventListener: ReturnType<typeof vi.fn>;
  fireRelease: () => void;
}

const TWO_CALLS = 2;
const wakeLockRequest = vi.fn();
/** Every `visibilitychange` listener a freshly loaded module adds: removed after each test. */
const visibilityListeners: EventListener[] = [];

function makeSentinel(): FakeSentinel {
  const listeners: Array<() => void> = [];
  return {
    release: vi.fn().mockResolvedValue(undefined),
    addEventListener: vi.fn((_type: string, listener: () => void) => {
      listeners.push(listener);
    }),
    fireRelease: () => listeners.forEach((listener) => listener()),
  };
}

/** The module keeps its lock state in module variables: load a fresh copy for each test. */
async function loadModule(): Promise<KeepScreenOn> {
  vi.resetModules();
  return await import('../../src/tauri/keep-screen-on.ts');
}

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  const addListener = document.addEventListener.bind(document);
  vi.spyOn(document, 'addEventListener').mockImplementation((type, listener, options) => {
    if (type === 'visibilitychange') visibilityListeners.push(listener as EventListener);
    addListener(type, listener, options);
  });
  wakeLockRequest.mockReset();
  vi.stubGlobal('navigator', { userAgent: 'test', wakeLock: { request: wakeLockRequest } });
  vi.mocked(invoke).mockResolvedValue(null);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
});

afterEach(() => {
  visibilityListeners.forEach((listener) => document.removeEventListener('visibilitychange', listener));
  visibilityListeners.length = 0;
});

describe('keepScreenOn', () => {
  it('requests both the web wake lock and the native plugin lock', async () => {
    wakeLockRequest.mockResolvedValue(makeSentinel());
    const { keepScreenOn } = await loadModule();
    await keepScreenOn();
    expect(wakeLockRequest).toHaveBeenCalledWith('screen');
    expect(invoke).toHaveBeenCalledWith('plugin:keep-screen-on|acquire', undefined, undefined);
  });

  it('only warns when a lock request fails', async () => {
    wakeLockRequest.mockRejectedValue(new Error('denied'));
    vi.mocked(invoke).mockRejectedValue('plugin missing');
    const { keepScreenOn } = await loadModule();
    await expect(keepScreenOn()).resolves.toBeUndefined();
    await vi.waitFor(() => expect(console.warn).toHaveBeenCalledTimes(TWO_CALLS));
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('web wake lock request failed: denied'));
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('native wake lock request failed'));
  });

  it('re-acquires the lock when the browser releases it while the lock is wanted', async () => {
    const first = makeSentinel();
    wakeLockRequest.mockResolvedValue(first);
    const { keepScreenOn } = await loadModule();
    await keepScreenOn();
    first.fireRelease();
    await vi.waitFor(() => expect(wakeLockRequest).toHaveBeenCalledTimes(TWO_CALLS));
  });

  it('re-acquires the lock when the page becomes visible again without one', async () => {
    wakeLockRequest.mockRejectedValueOnce(new Error('hidden')).mockResolvedValue(makeSentinel());
    const { keepScreenOn } = await loadModule();
    await keepScreenOn();
    setVisibility('hidden');
    expect(wakeLockRequest).toHaveBeenCalledTimes(1);
    setVisibility('visible');
    await vi.waitFor(() => expect(wakeLockRequest).toHaveBeenCalledTimes(TWO_CALLS));
  });

  it('installs the visibility listener only once', async () => {
    wakeLockRequest.mockRejectedValue(new Error('no lock'));
    const { keepScreenOn } = await loadModule();
    await keepScreenOn();
    await keepScreenOn();
    expect(visibilityListeners).toHaveLength(1);
  });
});

describe('keepScreenOff', () => {
  it('releases the web lock and the native lock', async () => {
    const sentinel = makeSentinel();
    wakeLockRequest.mockResolvedValue(sentinel);
    const { keepScreenOn, keepScreenOff } = await loadModule();
    await keepScreenOn();
    await keepScreenOff();
    expect(sentinel.release).toHaveBeenCalledOnce();
    expect(invoke).toHaveBeenCalledWith('plugin:keep-screen-on|release', undefined, undefined);
  });

  it('does not re-acquire after being released on purpose', async () => {
    const sentinel = makeSentinel();
    wakeLockRequest.mockResolvedValue(sentinel);
    const { keepScreenOn, keepScreenOff } = await loadModule();
    await keepScreenOn();
    await keepScreenOff();
    sentinel.fireRelease();
    setVisibility('visible');
    expect(wakeLockRequest).toHaveBeenCalledTimes(1);
  });

  it('still releases the native lock when the web release fails, and only warns', async () => {
    const sentinel = makeSentinel();
    sentinel.release.mockRejectedValue(new Error('stuck'));
    wakeLockRequest.mockResolvedValue(sentinel);
    vi.mocked(invoke).mockImplementation((command: string) =>
      command.endsWith('release') ? Promise.reject(new Error('native stuck')) : Promise.resolve(null),
    );
    const { keepScreenOn, keepScreenOff } = await loadModule();
    await keepScreenOn();
    await expect(keepScreenOff()).resolves.toBeUndefined();
    await vi.waitFor(() => expect(console.warn).toHaveBeenCalledTimes(TWO_CALLS));
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('failed to release web wake lock: stuck'));
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('failed to release native wake lock'));
  });

  it('works when no lock was ever taken', async () => {
    const { keepScreenOff } = await loadModule();
    await expect(keepScreenOff()).resolves.toBeUndefined();
    expect(invoke).toHaveBeenCalledWith('plugin:keep-screen-on|release', undefined, undefined);
  });
});

describe('KeepScreenOnError', () => {
  it('carries its name and cause', async () => {
    const { KeepScreenOnError } = await loadModule();
    const cause = new Error('root');
    expect(new KeepScreenOnError('m', cause)).toMatchObject({ name: 'KeepScreenOnError', cause });
  });
});
