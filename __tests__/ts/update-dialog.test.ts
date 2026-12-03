// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Update, UpdaterProgress } from '../../src/tauri/updater.ts';
import { byId, mountHtml, polyfillDialog } from '../helpers/dom.ts';
import { checkForUpdate } from '../../src/ts/update-dialog.ts';

const mocks = vi.hoisted(() => ({
  updaterCheck: vi.fn(),
  updaterClose: vi.fn(),
  updaterDownloadAndInstall: vi.fn(),
  processRelaunch: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('../../src/tauri/updater.ts', () => mocks);
vi.mock('../../src/tauri/process.ts', () => ({ processRelaunch: mocks.processRelaunch }));
vi.mock('../../src/tauri/log.ts', () => ({ logError: mocks.logError }));

const HALF = 50;
const TOTAL = 200;
const DONE = 100;
const OVER = 500;
const MIB_AND_HALF = 1572864;
const FULL = 100;

/** `null` stands for a release without notes (an `undefined` argument would use the default). */
function fakeUpdate(body: string | null = ' Fixes things. '): Update {
  return { version: '2.0.0', currentVersion: '1.0.0', body: body ?? undefined } as unknown as Update;
}

function mount(): void {
  mountHtml(`
    <dialog id="update-dialog">
      <p id="update-message"></p>
      <p id="update-notes" hidden></p>
      <div id="update-progress-block" hidden>
        <progress id="update-progress" max="100" value="10"></progress>
        <output id="update-status" role="alert">old</output>
      </div>
      <button type="button" id="update-install" hidden disabled>Install</button>
      <button type="button" id="update-later" disabled>Later</button>
    </dialog>`);
}

/** Starts the check and waits until the dialog is on screen. The outcome is boxed so `await` does not wait for it. */
async function openWith(update: Update): Promise<{ outcome: Promise<string> }> {
  mocks.updaterCheck.mockResolvedValue(update);
  const outcome = checkForUpdate();
  await vi.waitFor(() => expect(byId<HTMLDialogElement>('update-dialog').open).toBe(true));
  return { outcome };
}

beforeEach(() => {
  polyfillDialog();
  mount();
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.updaterClose.mockResolvedValue(undefined);
  mocks.updaterDownloadAndInstall.mockResolvedValue(undefined);
  mocks.processRelaunch.mockResolvedValue(undefined);
  mocks.logError.mockResolvedValue(undefined);
});

describe('checkForUpdate without a dialog', () => {
  it("returns 'none' when no update is available", async () => {
    mocks.updaterCheck.mockResolvedValue(null);
    await expect(checkForUpdate()).resolves.toBe('none');
    expect(byId<HTMLDialogElement>('update-dialog').open).toBe(false);
  });

  it("returns 'unavailable' and logs the whole cause chain when the check fails", async () => {
    mocks.updaterCheck.mockRejectedValue(new Error('check failed', { cause: new Error('no network') }));
    await expect(checkForUpdate()).resolves.toBe('unavailable');
    expect(mocks.logError).toHaveBeenCalledWith('Update check failed: check failed <- no network');
  });

  it('describes a non-Error rejection', async () => {
    mocks.updaterCheck.mockRejectedValue('plain text');
    await checkForUpdate();
    expect(mocks.logError).toHaveBeenCalledWith('Update check failed: plain text');
  });

  it('survives a failing logger', async () => {
    mocks.updaterCheck.mockRejectedValue(new Error('x'));
    mocks.logError.mockRejectedValue(new Error('log broken'));
    await expect(checkForUpdate()).resolves.toBe('unavailable');
  });
});

describe('the update dialog', () => {
  it('announces the versions, shows the trimmed notes and enables both buttons', async () => {
    const { outcome } = await openWith(fakeUpdate());
    expect(byId('update-message').textContent).toBe('Version 2.0.0 is available (you have 1.0.0).');
    expect(byId('update-notes').textContent).toBe('Fixes things.');
    expect(byId('update-notes').hidden).toBe(false);
    expect(byId('update-progress-block').hidden).toBe(true);
    expect(byId('update-status').hasAttribute('role')).toBe(false);
    expect(byId<HTMLButtonElement>('update-install').hidden).toBe(false);
    expect(byId<HTMLButtonElement>('update-install').disabled).toBe(false);
    expect(byId<HTMLButtonElement>('update-later').disabled).toBe(false);
    byId('update-later').click();
    await outcome;
  });

  it('hides the notes when the release has none', async () => {
    const { outcome } = await openWith(fakeUpdate(null));
    expect(byId('update-notes').hidden).toBe(true);
    byId('update-later').click();
    await outcome;
  });
});

describe('declining the update', () => {
  it("returns 'declined' and releases the update", async () => {
    const update = fakeUpdate();
    const { outcome } = await openWith(update);
    byId('update-later').click();
    await expect(outcome).resolves.toBe('declined');
    expect(mocks.updaterClose).toHaveBeenCalledWith(update);
    expect(byId<HTMLDialogElement>('update-dialog').open).toBe(false);
    expect(mocks.updaterDownloadAndInstall).not.toHaveBeenCalled();
  });

  it('counts closing the dialog (Escape) as declining', async () => {
    const { outcome } = await openWith(fakeUpdate());
    byId<HTMLDialogElement>('update-dialog').close();
    await expect(outcome).resolves.toBe('declined');
  });

  it('logs, but still declines, when the update cannot be released', async () => {
    mocks.updaterClose.mockRejectedValue(new Error('stuck'));
    const { outcome } = await openWith(fakeUpdate());
    byId('update-later').click();
    await expect(outcome).resolves.toBe('declined');
    expect(mocks.logError).toHaveBeenCalledWith('Update not released: stuck');
  });
});

describe('installing the update', () => {
  it("downloads, relaunches and returns 'installed'", async () => {
    const update = fakeUpdate();
    const { outcome } = await openWith(update);
    byId('update-install').click();
    await expect(outcome).resolves.toBe('installed');
    expect(mocks.updaterDownloadAndInstall).toHaveBeenCalledWith(update, expect.any(Function));
    expect(mocks.processRelaunch).toHaveBeenCalledOnce();
    expect(byId('update-status').textContent).toBe('Installing the update...');
    expect(byId<HTMLButtonElement>('update-install').disabled).toBe(true);
    expect(byId<HTMLButtonElement>('update-later').disabled).toBe(true);
  });

  it('shows a percentage when the size is known, never above 100%', async () => {
    const percents: Array<string | null> = [];
    mocks.updaterDownloadAndInstall.mockImplementation((_update: Update, onProgress: (p: UpdaterProgress) => void) => {
      onProgress({ bytesDownloaded: DONE, contentLength: TOTAL });
      percents.push(byId('update-status').textContent);
      onProgress({ bytesDownloaded: OVER, contentLength: TOTAL });
      percents.push(byId('update-status').textContent);
      return Promise.resolve();
    });
    const { outcome } = await openWith(fakeUpdate());
    byId('update-install').click();
    await outcome;
    expect(percents).toEqual([`${HALF}%`, `${FULL}%`]);
    expect(byId<HTMLProgressElement>('update-progress').value).toBe(FULL);
  });

  it('shows the downloaded size with an indeterminate bar when the size is unknown', async () => {
    const seen: string[] = [];
    mocks.updaterDownloadAndInstall.mockImplementation((_update: Update, onProgress: (p: UpdaterProgress) => void) => {
      onProgress({ bytesDownloaded: MIB_AND_HALF });
      seen.push(byId('update-status').textContent ?? '');
      seen.push(String(byId('update-progress').hasAttribute('value')));
      return Promise.resolve();
    });
    const { outcome } = await openWith(fakeUpdate());
    byId('update-install').click();
    await outcome;
    expect(seen).toEqual(['1.5 MiB downloaded', 'false']);
  });

  it("returns 'failed', explains it and lets the player close the dialog", async () => {
    mocks.updaterDownloadAndInstall.mockRejectedValue(new Error('disk full', { cause: new Error('ENOSPC') }));
    const { outcome } = await openWith(fakeUpdate());
    byId('update-install').click();
    await expect(outcome).resolves.toBe('failed');
    const status = byId('update-status');
    expect(status.getAttribute('role')).toBe('alert');
    expect(status.textContent).toBe('The update failed. Please try again later.');
    expect(byId<HTMLButtonElement>('update-install').hidden).toBe(true);
    expect(byId<HTMLButtonElement>('update-later').disabled).toBe(false);
    expect(document.activeElement).toBe(byId('update-later'));
    expect(mocks.logError).toHaveBeenCalledWith('Update failed: disk full <- ENOSPC');
    byId('update-later').click();
    expect(byId<HTMLDialogElement>('update-dialog').open).toBe(false);
  });

  it("returns 'failed' when the relaunch itself fails", async () => {
    mocks.processRelaunch.mockRejectedValue(new Error('cannot relaunch'));
    const { outcome } = await openWith(fakeUpdate());
    byId('update-install').click();
    await expect(outcome).resolves.toBe('failed');
  });
});

describe('checkForUpdate with missing markup', () => {
  it('fails loudly, naming the missing element', async () => {
    mountHtml('<div></div>');
    mocks.updaterCheck.mockResolvedValue(fakeUpdate());
    await expect(checkForUpdate()).rejects.toThrow('update-message');
  });
});
