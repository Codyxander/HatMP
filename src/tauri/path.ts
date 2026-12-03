// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/path
 * @description Thin wrapper around `@tauri-apps/api/path`.
 * Provides typed error boundaries for filesystem path resolution functions.
 */
import { join, appLocalDataDir } from '@tauri-apps/api/path';

/**
 * Typed error thrown by any `tauri/path` wrapper function.
 * The original Tauri error is preserved on the `cause` property.
 */
export class PathError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'PathError';
  }
}
/**
 * Joins path segments into a single platform-appropriate path.
 *
 * @param parts - Path segments to join
 * @returns The joined path
 * @throws {PathError} If the underlying Tauri `join` call fails
 *
 * @example
 * const path = await pathJoin('/home/user/.local', 'resources', 'images')
 * // → '/home/user/.local/resources/images'
 */
export async function pathJoin(...parts: string[]): Promise<string> {
  try {
    return await join(...parts);
  } catch (err) {
    throw new PathError(`pathJoin: failed for [${parts.join(', ')}]`, err);
  }
}
/**
 * Returns the application's local data directory.
 * On Windows: `C:\Users\<user>\AppData\Local\<bundle-id>\`.
 * On Android: the app's internal storage directory.
 *
 * @returns Absolute path to the local data directory
 * @throws {PathError} If the path cannot be resolved
 */
export async function pathAppLocalDataDir(): Promise<string> {
  try {
    return await appLocalDataDir();
  } catch (err) {
    throw new PathError('pathAppLocalDataDir: failed', err);
  }
}
