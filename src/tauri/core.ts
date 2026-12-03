// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/core
 * @description Thin wrapper around `@tauri-apps/api/core`.
 * Routes all `invoke()` and `convertFileSrc()` calls through typed error
 * boundaries so business logic never catches raw Tauri internals.
 */
import { invoke, convertFileSrc } from '@tauri-apps/api/core';

/**
 * Typed error thrown by any `tauri/core` wrapper function.
 * The original Tauri error is preserved on the `cause` property.
 */
export class CoreError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'CoreError';
  }
}

/**
 * Invokes a Tauri backend command.
 *
 * @param cmd - Rust command name (snake_case, matches `#[tauri::command]`)
 * @param args - Arguments forwarded to the command
 * @param options - Tauri invoke options
 * @returns Value returned by the Rust command
 * @throws {CoreError} If the backend command rejects or throws
 *
 * @example
 * const result = await tauriInvoke('download_assets', { version: '1.0', baseUrl: 'https://...' })
 */
export async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>, options?: import('@tauri-apps/api/core').InvokeOptions): Promise<T> {
  try {
    return await invoke(cmd, args, options);
  } catch (err) {
    throw new CoreError(`tauriInvoke: failed to invoke "${cmd}"`, err);
  }
}
/**
 * Converts a local file path to an `asset://` URL usable in the frontend
 * (e.g. as an `<img src>` or CSS `url()`).
 *
 * @param filePath - Absolute local path to the file
 * @param protocol - URL protocol prefix (default: `'asset'`)
 * @returns The converted URL (e.g. `asset://localhost/path/to/file.png`)
 * @throws {CoreError} If the conversion fails
 *
 * @example
 * const url = tauriConvertFileSrc('/home/user/.local/share/hatmp/resources/bg.png')
 * // → 'asset://localhost/home/user/.local/share/hatmp/resources/bg.png'
 */
export function tauriConvertFileSrc(filePath: string, protocol: string = 'asset'): string {
  try {
    return convertFileSrc(filePath, protocol);
  } catch (err) {
    throw new CoreError(
      `tauriConvertFileSrc: failed for "${filePath}"`,
      err
    );
  }
}
