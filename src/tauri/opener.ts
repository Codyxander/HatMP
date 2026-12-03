// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/opener
 * @description Thin wrapper around `@tauri-apps/plugin-opener` on native,
 * backed by `window.open` in a plain browser tab for URLs. `openerOpenPath`
 * and `openerRevealItemInDir` have no browser equivalent (no local filesystem
 * access) and are left native-only — nothing on the web code path calls them.
 */
import { isTauri } from '@tauri-apps/api/core';
import { openUrl, openPath, revealItemInDir } from '@tauri-apps/plugin-opener';

export class OpenerError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'OpenerError';
  }
}

/**
 * Opens a URL in the system's default browser (native) or a new tab (web).
 *
 * @param url - URL to open
 * @param openWith - Optional application identifier (native only)
 * @throws {OpenerError} If the URL cannot be opened, or the browser blocked the popup
 */
export async function openerOpenUrl(url: string, openWith?: string): Promise<void> {
  try {
    if (!isTauri()) {
      const win = globalThis.open(url, '_blank', 'noopener,noreferrer');
      if (!win) throw new Error('window.open was blocked by the browser');
      return;
    }
    await openUrl(url, openWith);
  } catch (err) {
    throw new OpenerError(`openerOpenUrl: failed for "${url}"`, err);
  }
}

/**
 * Opens a file or directory with its default application. Native only.
 *
 * @param path - Absolute path to the file or directory
 * @param openWith - Optional application identifier to use instead of the default
 * @throws {OpenerError} If the path cannot be opened
 */
export async function openerOpenPath(path: string, openWith?: string): Promise<void> {
  try {
    await openPath(path, openWith);
  } catch (err) {
    throw new OpenerError(`openerOpenPath: failed for "${path}"`, err);
  }
}

/**
 * Opens the parent directory of a file in the system file explorer,
 * with the file selected/highlighted. Native only.
 *
 * @param path - Absolute path to the file to reveal
 * @throws {OpenerError} If the item cannot be revealed
 */
export async function openerRevealItemInDir(path: string): Promise<void> {
  try {
    await revealItemInDir(path);
  } catch (err) {
    throw new OpenerError(
      `openerRevealItemInDir: failed for "${path}"`,
      err
    );
  }
}
