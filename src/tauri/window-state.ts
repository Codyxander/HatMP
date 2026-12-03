// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/window-state
 * @description Thin wrapper around `@tauri-apps/plugin-window-state`.
 * Provides typed error boundaries for saving and restoring the main window state
 * (size, position, maximised, fullscreen…) across sessions.
 *
 * `StateFlags` is re-exported directly for convenience — use it to select
 * which properties to persist (e.g. `StateFlags.SIZE | StateFlags.POSITION`).
 *
 * Only desktop Tauri builds have a window state: the plugin is registered on
 * Windows and Linux only (src-tauri/src/lib.rs, capabilities/desktop.json).
 * Elsewhere (a browser tab, Android) both functions do nothing.
 */
import { isTauri } from '@tauri-apps/api/core';
import { platform } from '@tauri-apps/plugin-os';
import {
  restoreStateCurrent,
  saveWindowState,
  StateFlags,
} from '@tauri-apps/plugin-window-state';

const MOBILE_PLATFORMS = new Set(['android', 'ios']);

/**
 * Whether the window-state plugin exists here: a desktop Tauri build.
 */
export function hasWindowState(): boolean {
  return isTauri() && !MOBILE_PLATFORMS.has(platform());
}

/** @see {@link https://docs.rs/tauri-plugin-window-state/latest/tauri_plugin_window_state/struct.StateFlags.html} */
export { StateFlags } from '@tauri-apps/plugin-window-state';

/**
 * Typed error thrown by any `tauri/window-state` wrapper function.
 * The original Tauri error is preserved on the `cause` property.
 */
export class WindowStateError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'WindowStateError';
  }
}
/**
 * Restores the previously saved window state for the current window.
 * Call this on application startup before the window is shown. Does nothing
 * outside a desktop Tauri build.
 *
 * @param flags - Bitmask of state properties to restore
 * @throws {WindowStateError} If the state cannot be restored
 *
 * @example
 * await windowStateRestore(StateFlags.SIZE | StateFlags.POSITION)
 */
export async function windowStateRestore(flags: number = StateFlags.ALL): Promise<void> {
  if (!hasWindowState()) return;
  try {
    await restoreStateCurrent(flags);
  } catch (err) {
    throw new WindowStateError('windowStateRestore: failed', err);
  }
}
/**
 * Saves the current window state so it can be restored on next launch.
 * Call this on application close or at key moments (e.g. before minimising).
 * Does nothing outside a desktop Tauri build.
 *
 * @param flags - Bitmask of state properties to save
 * @throws {WindowStateError} If the state cannot be saved
 */
export async function windowStateSave(flags: number = StateFlags.ALL): Promise<void> {
  if (!hasWindowState()) return;
  try {
    await saveWindowState(flags);
  } catch (err) {
    throw new WindowStateError('windowStateSave: failed', err);
  }
}
