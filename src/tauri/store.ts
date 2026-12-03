// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/store
 * @description Thin wrapper around `@tauri-apps/plugin-store` on native, backed
 * by `localStorage` in a plain browser tab (no Tauri backend to talk to).
 * Provides a simple key-value persistence API with a signature identical on
 * both platforms.
 */
import { isTauri } from '@tauri-apps/api/core';
import { Store } from '@tauri-apps/plugin-store';

/**
 * Typed error thrown by any `tauri/store` wrapper function.
 * The original Tauri error (or the underlying `localStorage` error on web)
 * is preserved on the `cause` property.
 */
export class StoreError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'StoreError';
  }
}

/**
 * @param storePath
 * @param key
 */
function webKey(storePath: string, key: string): string {
  return `tauri-store:${storePath}:${key}`;
}

/**
 * @param storePath
 */
function webKeyPrefix(storePath: string): string {
  return `tauri-store:${storePath}:`;
}

/**
 * @param prefix
 */
function webStoreKeysMatching(prefix: string): string[] {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  return keys;
}

/**
 * Retrieves a value from the store. On native, reads from the Tauri store
 * file at `storePath`; on web, reads the equivalent JSON-parsed entry from
 * `localStorage`, namespaced by `storePath`.
 *
 * @param storePath - Path to the store file (native) / key namespace (web)
 * @param key - Key to retrieve
 * @returns The stored value, or `null` if absent
 * @throws {StoreError} If loading the store or reading the key fails
 */
export async function storeGet(storePath: string, key: string): Promise<unknown> {
  if (!isTauri()) {
    try {
      const raw = localStorage.getItem(webKey(storePath, key));
      return raw === null ? null : JSON.parse(raw);
    } catch (err) {
      throw new StoreError(
        `storeGet: failed for "${key}" in "${storePath}"`,
        err
      );
    }
  }
  try {
    const store = await Store.load(storePath);
    return (await store.get(key)) ?? null;
  } catch (err) {
    throw new StoreError(
      `storeGet: failed for "${key}" in "${storePath}"`,
      err
    );
  }
}

/**
 * Writes a value to the store. On native, writes to the Tauri store file at
 * `storePath`; on web, JSON-stringifies the value into the equivalent
 * `localStorage` entry, namespaced by `storePath`.
 *
 * @param storePath - Path to the store file (native) / key namespace (web)
 * @param key - Key to write
 * @param value - Value to store
 * @throws {StoreError} If loading the store or writing the key fails
 */
export async function storeSet(storePath: string, key: string, value: unknown): Promise<void> {
  if (!isTauri()) {
    try {
      localStorage.setItem(webKey(storePath, key), JSON.stringify(value));
    } catch (err) {
      throw new StoreError(
        `storeSet: failed for "${key}" in "${storePath}"`,
        err
      );
    }
    return;
  }
  try {
    const store = await Store.load(storePath);
    await store.set(key, value);
  } catch (err) {
    throw new StoreError(
      `storeSet: failed for "${key}" in "${storePath}"`,
      err
    );
  }
}

/**
 * Deletes a key from the store. On native, deletes from the Tauri store file
 * at `storePath`; on web, removes the equivalent `localStorage` entry,
 * namespaced by `storePath`.
 *
 * @param storePath - Path to the store file (native) / key namespace (web)
 * @param key - Key to delete
 * @throws {StoreError} If loading the store or deleting the key fails
 */
export async function storeDelete(storePath: string, key: string): Promise<void> {
  if (!isTauri()) {
    try {
      localStorage.removeItem(webKey(storePath, key));
    } catch (err) {
      throw new StoreError(
        `storeDelete: failed for "${key}" in "${storePath}"`,
        err
      );
    }
    return;
  }
  try {
    const store = await Store.load(storePath);
    await store.delete(key);
  } catch (err) {
    throw new StoreError(
      `storeDelete: failed for "${key}" in "${storePath}"`,
      err
    );
  }
}

/**
 * Removes all entries from the store. On native, clears the Tauri store file
 * at `storePath`; on web, removes every `localStorage` entry namespaced by
 * `storePath` (other keys, and other stores' namespaces, are untouched).
 *
 * @param storePath - Path to the store file (native) / key namespace (web)
 * @throws {StoreError} If loading the store or clearing it fails
 */
export async function storeClear(storePath: string): Promise<void> {
  if (!isTauri()) {
    try {
      const prefix = webKeyPrefix(storePath);
      for (const key of webStoreKeysMatching(prefix)) {
        localStorage.removeItem(key);
      }
    } catch (err) {
      throw new StoreError(`storeClear: failed for "${storePath}"`, err);
    }
    return;
  }
  try {
    const store = await Store.load(storePath);
    await store.clear();
  } catch (err) {
    throw new StoreError(`storeClear: failed for "${storePath}"`, err);
  }
}

/**
 * Returns all keys currently stored in the store. On native, lists the keys
 * in the Tauri store file at `storePath`; on web, lists the `localStorage`
 * keys namespaced by `storePath`, with the namespace prefix stripped.
 *
 * @param storePath - Path to the store file (native) / key namespace (web)
 * @returns Array of key names (may be empty)
 * @throws {StoreError} If loading the store or listing the keys fails
 */
export async function storeKeys(storePath: string): Promise<string[]> {
  if (!isTauri()) {
    try {
      const prefix = webKeyPrefix(storePath);
      return webStoreKeysMatching(prefix).map((k) => k.slice(prefix.length));
    } catch (err) {
      throw new StoreError(`storeKeys: failed for "${storePath}"`, err);
    }
  }
  try {
    const store = await Store.load(storePath);
    return await store.keys();
  } catch (err) {
    throw new StoreError(`storeKeys: failed for "${storePath}"`, err);
  }
}
