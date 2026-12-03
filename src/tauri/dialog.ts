// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/dialog
 * @description Thin wrapper around `@tauri-apps/plugin-dialog` on native.
 * `dialogMessage`/`dialogAsk`/`dialogConfirm` fall back to a jQuery UI modal
 * in a plain browser tab (jquery-ui is already a project dependency, loaded
 * and assigned to `globalThis.$` by main.ts before any application code runs).
 * `dialogOpen`/`dialogSave` (native file pickers) have no such fallback —
 * `save-export.js` implements its own web file-I/O flow instead.
*/
import $ from 'jquery';
import { isTauri } from '@tauri-apps/api/core';
import { open, save, message, ask, confirm } from '@tauri-apps/plugin-dialog';

/**
 * Typed error thrown by any `tauri/dialog` wrapper function.
 * The original Tauri error (or the underlying jQuery UI modal error on web)
 * is preserved on the `cause` property.
 */
export class DialogError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'DialogError';
  }
}

/**
 * Shows a jQuery UI modal with the given buttons and resolves with the value
 * associated with whichever button the user clicked. Closing via the dialog's
 * own 'X' affordance resolves with the *last* button's value (the "no"/"cancel"
 * side) — dismissing a dialog without an explicit choice must never be
 * mistaken for an affirmative answer.
 *
 * @param msg
 * @param options
 */
function webDialog(
  msg: string,
  { title, buttons }: { title?: string; buttons: Array<[label: string, value: unknown]> },
): Promise<unknown> {
  return new Promise((resolvePromise, reject) => {
    try {
      const el = document.createElement('div');
      el.textContent = msg;
      document.body.appendChild(el);

      const cleanup = () => {
        $(el).dialog('destroy');
        el.remove();
      };

      $(el).dialog({
        title: title ?? '',
        modal: true,
        closeOnEscape: false,
        buttons: Object.fromEntries(
          buttons.map(([label, value]) => [
            label,
            function () {
              cleanup();
              resolvePromise(value);
            },
          ])
        ),
        close() {
          cleanup();
          resolvePromise(
                        (buttons.at(-1) as [label: string, value: unknown])[1]
          );
        },
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

/**
 * Opens a native file picker dialog. Native only — no browser equivalent
 * (no local filesystem access); nothing on the web code path calls this.
 *
 * @param options - Dialog options
 * @returns Selected path(s), or `null` if cancelled
 * @throws {DialogError} If the dialog cannot be opened
 */
export async function dialogOpen(options?: import('@tauri-apps/plugin-dialog').OpenDialogOptions): Promise<string|string[]|null> {
  try {
    return await open(options);
  } catch (err) {
    throw new DialogError('dialogOpen: failed', err);
  }
}

/**
 * Opens a native save-file dialog. Native only — no browser equivalent
 * (no local filesystem access); `save-export.js` implements its own web
 * file-I/O flow instead.
 *
 * @param options - Dialog options
 * @returns Chosen save path, or `null` if cancelled
 * @throws {DialogError} If the dialog cannot be opened
 */
export async function dialogSave(options?: import('@tauri-apps/plugin-dialog').SaveDialogOptions): Promise<string|null> {
  try {
    return await save(options);
  } catch (err) {
    throw new DialogError('dialogSave: failed', err);
  }
}

/**
 * Shows a message dialog (OK button only). On native, uses the Tauri dialog
 * plugin; on web, falls back to a jQuery UI modal.
 *
 * @param msg - Message text to display
 * @param options - Dialog options (title, kind)
 * @throws {DialogError} If the dialog cannot be shown
 */
export async function dialogMessage(msg: string, options?: import('@tauri-apps/plugin-dialog').MessageDialogOptions): Promise<void> {
  if (!isTauri()) {
    try {
      await webDialog(msg, { title: options?.title, buttons: [['OK', undefined]] });
      return;
    } catch (err) {
      throw new DialogError('dialogMessage: failed', err);
    }
  }
  try {
    await message(msg, options);
  } catch (err) {
    throw new DialogError('dialogMessage: failed', err);
  }
}

/**
 * Shows a question dialog (Yes / No buttons). On native, uses the Tauri
 * dialog plugin; on web, falls back to a jQuery UI modal — dismissing it via
 * the modal's own close affordance resolves as `false` (No), never `true`.
 *
 * @param msg - Question text to display
 * @param options - Dialog options
 * @returns `true` if the user clicked Yes
 * @throws {DialogError} If the dialog cannot be shown
 */
export async function dialogAsk(msg: string, options?: import('@tauri-apps/plugin-dialog').ConfirmDialogOptions): Promise<boolean> {
  if (!isTauri()) {
    try {
      return (
        await webDialog(msg, {
          title: options?.title,
          buttons: [['Yes', true], ['No', false]],
        })
      ) as boolean;
    } catch (err) {
      throw new DialogError('dialogAsk: failed', err);
    }
  }
  try {
    return await ask(msg, options);
  } catch (err) {
    throw new DialogError('dialogAsk: failed', err);
  }
}

/**
 * Shows a confirmation dialog (OK / Cancel buttons). On native, uses the
 * Tauri dialog plugin; on web, falls back to a jQuery UI modal — dismissing
 * it via the modal's own close affordance resolves as `false` (Cancel),
 * never `true`.
 *
 * @param msg - Confirmation text to display
 * @param options - Dialog options
 * @returns `true` if the user clicked OK
 * @throws {DialogError} If the dialog cannot be shown
 */
export async function dialogConfirm(msg: string, options?: import('@tauri-apps/plugin-dialog').ConfirmDialogOptions): Promise<boolean> {
  if (!isTauri()) {
    try {
      return (
        await webDialog(msg, {
          title: options?.title,
          buttons: [['OK', true], ['Cancel', false]],
        })
      ) as boolean;
    } catch (err) {
      throw new DialogError('dialogConfirm: failed', err);
    }
  }
  try {
    return await confirm(msg, options);
  } catch (err) {
    throw new DialogError('dialogConfirm: failed', err);
  }
}
