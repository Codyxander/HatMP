// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/os
 * @description Thin wrapper around `@tauri-apps/plugin-os`.
 * Provides typed error boundaries for OS detection functions.
 *
 * Note: all three functions are **synchronous** in the underlying plugin.
 */
import { platform, version, arch } from '@tauri-apps/plugin-os';

/**
 * Typed error thrown by any `tauri/os` wrapper function.
 * The original Tauri error is preserved on the `cause` property.
 */
export class OsError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'OsError';
  }
}
/**
 * Returns the current operating system platform.
 *
 * @returns Platform identifier
 * @throws {OsError} If the platform cannot be determined
 */
export function osPlatform(): import('@tauri-apps/plugin-os').Platform {
  try {
    return platform();
  } catch (err) {
    throw new OsError('osPlatform: failed', err);
  }
}
/**
 * Returns the OS version string (e.g. `'11.0.0'` on Windows 11).
 *
 * @returns OS version string
 * @throws {OsError} If the version cannot be determined
 */
export function osVersion(): string {
  try {
    return version();
  } catch (err) {
    throw new OsError('osVersion: failed', err);
  }
}
/**
 * Returns the CPU architecture (e.g. `'x86_64'`, `'aarch64'`).
 *
 * @returns Architecture identifier
 * @throws {OsError} If the architecture cannot be determined
 */
export function osArch(): string {
  try {
    return arch();
  } catch (err) {
    throw new OsError('osArch: failed', err);
  }
}
