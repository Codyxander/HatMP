// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// In-app update of the desktop builds: looks for a newer release (the latest.json of the latest
// GitHub release, see the tauri-updater skill), asks the player, then downloads, installs and
// restarts. A browser tab and Android have no updater: updaterCheck() resolves to null there.

import { logError } from '@tauri/log.ts';
import { processRelaunch } from '@tauri/process.ts';
import {
  updaterCheck,
  updaterClose,
  updaterDownloadAndInstall,
  type Update,
  type UpdaterProgress,
} from '@tauri/updater.ts';
import { errMessage } from './err-message.ts';

export type UpdateOutcome = 'none' | 'unavailable' | 'declined' | 'installed' | 'failed';

const PERCENT_MAX = 100;
const BYTES_PER_MIB = 1024 ** 2;

// Static elements of index.html (never conditionally rendered). A missing one is a markup bug,
// so fail loudly with its ID rather than on a `null` somewhere else.
function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) {
    throw new TypeError(`update-dialog: #${id} is missing or is not a ${type.name}`);
  }
  return element;
}

const dialog = () => byId('update-dialog', HTMLDialogElement);
const installButton = () => byId('update-install', HTMLButtonElement);
const laterButton = () => byId('update-later', HTMLButtonElement);
const progressBar = () => byId('update-progress', HTMLProgressElement);
const progressBlock = () => byId('update-progress-block', HTMLElement);
const statusLabel = () => byId('update-status', HTMLElement);

/**
 * "outer <- inner" messages of an error and its causes: the wrappers of src/tauri/ keep the
 * Tauri error (network, signature, ...) as the `cause` of their own.
 */
function describe(err: unknown): string {
  const messages = (e: unknown): string[] =>
    e instanceof Error ? [e.message, ...messages(e.cause)] : [];
  const parts = messages(err);
  return parts.length ? parts.join(' <- ') : errMessage(err);
}

async function log(message: string): Promise<void> {
  try {
    await logError(message);
  } catch {
    /* logging must never get in the way */
  }
}

/**
 * Fills the dialog for `update` and opens it as a modal.
 */
function openDialog(update: Update): void {
  byId('update-message', HTMLElement).textContent = `Version ${update.version} is available (you have ${update.currentVersion}).`;
  // The notes come from the published manifest: plain text only, never markup.
  const notes = byId('update-notes', HTMLElement);
  notes.textContent = update.body?.trim() ?? '';
  notes.hidden = !notes.textContent;
  progressBlock().hidden = true;
  const status = statusLabel();
  status.removeAttribute('role');
  status.textContent = '';
  installButton().hidden = false;
  installButton().disabled = false;
  laterButton().disabled = false;
  dialog().showModal();
}

/**
 * Resolves with true for "Install now", false for "Later" or a close request (Escape).
 */
function waitForChoice(): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const install = installButton();
    const later = laterButton();
    const modal = dialog();
    const settle = (choice: boolean): void => {
      install.removeEventListener('click', onInstall);
      later.removeEventListener('click', onLater);
      modal.removeEventListener('close', onLater);
      resolve(choice);
    };
    const onInstall = () => settle(true);
    const onLater = () => {
      if (modal.open) modal.close();
      settle(false);
    };
    install.addEventListener('click', onInstall);
    later.addEventListener('click', onLater);
    modal.addEventListener('close', onLater);
  });
}

function showProgress({ bytesDownloaded, contentLength }: UpdaterProgress): void {
  const bar = progressBar();
  if (contentLength) {
    const percent = Math.min(PERCENT_MAX, Math.round((bytesDownloaded / contentLength) * PERCENT_MAX));
    bar.value = percent;
    statusLabel().textContent = `${percent}%`;
  } else {
    // unknown total: an indeterminate bar, and the downloaded size
    bar.removeAttribute('value');
    statusLabel().textContent = `${(bytesDownloaded / BYTES_PER_MIB).toFixed(1)} MiB downloaded`;
  }
}

async function install(update: Update): Promise<void> {
  installButton().disabled = true;
  laterButton().disabled = true;
  progressBlock().hidden = false;
  progressBar().removeAttribute('value');
  statusLabel().textContent = 'Downloading the update...';

  await updaterDownloadAndInstall(update, showProgress);
  statusLabel().textContent = 'Installing the update...';
  // Windows: the NSIS installer has already closed the app. Linux (AppImage): restart to apply.
  await processRelaunch();
}

/**
 * Shows the failure in the dialog; "Later" closes it.
 */
async function showFailure(err: unknown): Promise<void> {
  const status = statusLabel();
  status.setAttribute('role', 'alert');
  status.textContent = 'The update failed. Please try again later.';
  progressBlock().hidden = false;
  installButton().hidden = true;
  const later = laterButton();
  later.disabled = false;
  later.addEventListener('click', () => dialog().close(), { once: true });
  later.focus();
  await log(`Update failed: ${describe(err)}`);
}

/**
 * Looks for an update and, if there is one, offers to install it. Never throws: an update must
 * never get in the way of the game.
 * @returns what happened, for the logs and the tests
 */
export async function checkForUpdate(): Promise<UpdateOutcome> {
  let update: Update | null;
  try {
    update = await updaterCheck();
  } catch (err) {
    await log(`Update check failed: ${describe(err)}`);
    return 'unavailable';
  }
  if (!update) return 'none';

  openDialog(update);
  if (!(await waitForChoice())) {
    try {
      await updaterClose(update);
    } catch (err) {
      await log(`Update not released: ${describe(err)}`);
    }
    return 'declined';
  }

  try {
    await install(update);
    return 'installed';
  } catch (err) {
    await showFailure(err);
    return 'failed';
  }
}
