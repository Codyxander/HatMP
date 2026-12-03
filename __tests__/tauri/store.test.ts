// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { isTauri } from '@tauri-apps/api/core';
import { Store } from '@tauri-apps/plugin-store';
import {
  StoreError,
  storeClear,
  storeDelete,
  storeGet,
  storeKeys,
  storeSet,
} from '../../src/tauri/store.ts';

const STORE = 'settings.json';
const OTHER_STORE = 'other.json';
const LEVEL = 3;

describe('@tauri/store in the browser (localStorage)', () => {
  it('round-trips JSON values under a prefixed key', async () => {
    await storeSet(STORE, 'volume', { level: LEVEL });
    expect(localStorage.getItem(`tauri-store:${STORE}:volume`)).toBe(`{"level":${LEVEL}}`);
    await expect(storeGet(STORE, 'volume')).resolves.toEqual({ level: LEVEL });
  });

  it('returns null for a missing key', async () => {
    await expect(storeGet(STORE, 'missing')).resolves.toBeNull();
  });

  it('deletes a key', async () => {
    await storeSet(STORE, 'a', 'y');
    await storeDelete(STORE, 'a');
    await expect(storeGet(STORE, 'a')).resolves.toBeNull();
  });

  it('lists and clears only the keys of its own store', async () => {
    await storeSet(STORE, 'a', 'first');
    await storeSet(STORE, 'b', 'second');
    await storeSet(OTHER_STORE, 'c', 'third');
    expect((await storeKeys(STORE)).sort()).toEqual(['a', 'b']);
    await storeClear(STORE);
    await expect(storeKeys(STORE)).resolves.toEqual([]);
    await expect(storeKeys(OTHER_STORE)).resolves.toEqual(['c']);
  });

  it('wraps corrupt JSON in a StoreError', async () => {
    localStorage.setItem(`tauri-store:${STORE}:bad`, '{not json');
    const error = await storeGet(STORE, 'bad').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StoreError);
    expect((error as Error).message).toContain('"bad"');
  });

  it('wraps storage failures in a StoreError', async () => {
    const failure = new Error('quota');
    localStorage.setItem(`tauri-store:${STORE}:a`, '"x"');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw failure;
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw failure;
    });
    await expect(storeSet(STORE, 'a', 'y')).rejects.toMatchObject({ name: 'StoreError', cause: failure });
    await expect(storeDelete(STORE, 'a')).rejects.toBeInstanceOf(StoreError);
    await expect(storeClear(STORE)).rejects.toBeInstanceOf(StoreError);
  });
});

describe('@tauri/store inside Tauri (plugin-store)', () => {
  const arrangeTauri = (): void => {
    vi.mocked(isTauri).mockReturnValue(true);
  };

  it('round-trips values through the plugin store and not localStorage', async () => {
    arrangeTauri();
    await storeSet(STORE, 'k', 'v');
    await expect(storeGet(STORE, 'k')).resolves.toBe('v');
    expect(localStorage.length).toBe(0);
    await expect(storeKeys(STORE)).resolves.toEqual(['k']);
    await storeDelete(STORE, 'k');
    await expect(storeGet(STORE, 'k')).resolves.toBeNull();
  });

  it('clears the plugin store', async () => {
    arrangeTauri();
    await storeSet(STORE, 'k', 'v');
    await storeClear(STORE);
    await expect(storeKeys(STORE)).resolves.toEqual([]);
  });

  it('wraps a plugin failure in a StoreError for each operation', async () => {
    arrangeTauri();
    const failure = new Error('load failed');
    vi.spyOn(Store, 'load').mockRejectedValue(failure);
    const calls = [
      storeGet(STORE, 'k'),
      storeSet(STORE, 'k', 'v'),
      storeDelete(STORE, 'k'),
      storeClear(STORE),
      storeKeys(STORE),
    ];
    await Promise.all(
      calls.map((call) => expect(call).rejects.toMatchObject({ name: 'StoreError', cause: failure })),
    );
  });
});
