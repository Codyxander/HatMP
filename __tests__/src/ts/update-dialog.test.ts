// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { checkForUpdate, type UpdateOutcome } from '@ts/update-dialog';
import { updaterCheck, updaterClose, updaterDownloadAndInstall, type Update, type UpdaterProgress } from '@tauri/updater';
import { processRelaunch } from '@tauri/process';
import { logError } from '@tauri/log';
import { installDialogPolyfill } from '../../helpers/dialog.ts';

/**
 * checkForUpdate: checks the Tauri updater, offers the update in a modal
 * <dialog>, then installs (and relaunches) or declines. It must never throw.
 * The install/relaunch path is driven through the module's own DOM.
 */

installDialogPolyfill();

vi.mock('@tauri/updater', () => ({
	updaterCheck: vi.fn(),
	updaterClose: vi.fn(),
	updaterDownloadAndInstall: vi.fn(),
}));
vi.mock('@tauri/process', () => ({
	processRelaunch: vi.fn(),
}));
vi.mock('@tauri/log', () => ({
	logError: vi.fn(),
}));

const update: Update = {
	version: '2.0.0',
	currentVersion: '1.0.0',
	body: '  Bug fixes and new levels  ',
} as Update;

let dialog: HTMLDialogElement;
let message: HTMLElement;
let notes: HTMLElement;
let progressBlock: HTMLElement;
let progressBar: HTMLProgressElement;
let status: HTMLElement;
let installButton: HTMLButtonElement;
let laterButton: HTMLButtonElement;

function buildDom(): void {
	dialog = document.createElement('dialog');
	dialog.id = 'update-dialog';
	message = document.createElement('div');
	message.id = 'update-message';
	notes = document.createElement('div');
	notes.id = 'update-notes';
	notes.hidden = true;
	progressBlock = document.createElement('div');
	progressBlock.id = 'update-progress-block';
	progressBlock.hidden = true;
	progressBar = document.createElement('progress');
	progressBar.id = 'update-progress';
	progressBar.max = 100;
	status = document.createElement('output');
	status.id = 'update-status';
	installButton = document.createElement('button');
	installButton.id = 'update-install';
	laterButton = document.createElement('button');
	laterButton.id = 'update-later';
	progressBlock.append(progressBar, status);
	dialog.append(message, notes, progressBlock, installButton, laterButton);
	document.body.appendChild(dialog);
}

beforeEach(() => {
	buildDom();
	vi.mocked(updaterCheck).mockResolvedValue(null);
	vi.mocked(updaterClose).mockResolvedValue(undefined);
	vi.mocked(updaterDownloadAndInstall).mockResolvedValue(undefined);
	vi.mocked(processRelaunch).mockResolvedValue(undefined);
	vi.mocked(logError).mockResolvedValue(undefined);
});

afterEach(() => {
	document.body.innerHTML = '';
});

/** Lets the async checkForUpdate() reach its first await resolution. */
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('checkForUpdate — no update', () => {
	it('returns "none" without touching the dialog when the check resolves null', async () => {
		await expect(checkForUpdate()).resolves.toBe<UpdateOutcome>('none');
		expect(dialog.open).toBe(false);
		expect(updaterDownloadAndInstall).not.toHaveBeenCalled();
	});

	it('returns "unavailable" and logs when the check fails', async () => {
		vi.mocked(updaterCheck).mockRejectedValue(new Error('network down'));
		await expect(checkForUpdate()).resolves.toBe<UpdateOutcome>('unavailable');
		expect(dialog.open).toBe(false);
		expect(vi.mocked(logError).mock.calls[0]?.[0]).toContain('Update check failed');
		expect(vi.mocked(logError).mock.calls[0]?.[0]).toContain('network down');
	});
});

describe('checkForUpdate — dialog content', () => {
	it('fills the dialog and opens it as a modal', async () => {
		vi.mocked(updaterCheck).mockResolvedValue(update);
		const pending = checkForUpdate();
		await flush();

		expect(dialog.open).toBe(true);
		expect(message.textContent).toBe('Version 2.0.0 is available (you have 1.0.0).');
		expect(notes.textContent).toBe('Bug fixes and new levels');
		expect(notes.hidden).toBe(false); // trimmed body is not empty
		expect(progressBlock.hidden).toBe(true);
		expect(status.hasAttribute('role')).toBe(false);
		expect(installButton.hidden).toBe(false);
		expect(installButton.disabled).toBe(false);

		laterButton.click();
		await pending;
	});

	it('hides the notes when the release body is empty', async () => {
		vi.mocked(updaterCheck).mockResolvedValue({ ...update, body: '   ' } as Update);
		const pending = checkForUpdate();
		await flush();

		expect(notes.textContent).toBe('');
		expect(notes.hidden).toBe(true);

		laterButton.click();
		await pending;
	});
});

describe('checkForUpdate — declining', () => {
	it('returns "declined" and releases the update on "Later"', async () => {
		vi.mocked(updaterCheck).mockResolvedValue(update);
		const pending = checkForUpdate();
		await flush();

		laterButton.click();
		await expect(pending).resolves.toBe<UpdateOutcome>('declined');

		expect(updaterClose).toHaveBeenCalledWith(update);
		expect(updaterDownloadAndInstall).not.toHaveBeenCalled();
		expect(dialog.open).toBe(false);
	});

	it('returns "declined" on a close request (Esc) and still releases the update', async () => {
		vi.mocked(updaterCheck).mockResolvedValue(update);
		const pending = checkForUpdate();
		await flush();

		dialog.close(); // fires the `close` event the module listens to
		await expect(pending).resolves.toBe<UpdateOutcome>('declined');
		expect(updaterClose).toHaveBeenCalledOnce();
	});

	it('still returns "declined" when releasing the update fails', async () => {
		vi.mocked(updaterCheck).mockResolvedValue(update);
		vi.mocked(updaterClose).mockRejectedValue(new Error('release failed'));
		const pending = checkForUpdate();
		await flush();

		laterButton.click();
		await expect(pending).resolves.toBe<UpdateOutcome>('declined');
		expect(vi.mocked(logError).mock.calls[0]?.[0]).toContain('Update not released');
	});
});

describe('checkForUpdate — installing', () => {
	it('installs, relaunches and reports "installed"', async () => {
		vi.mocked(updaterCheck).mockResolvedValue(update);
		vi.mocked(updaterDownloadAndInstall).mockImplementation(async () => {
			// Simulate the module's own progress callback firing mid-install.
			return undefined;
		});
		const pending = checkForUpdate();
		await flush();

		installButton.click();
		await expect(pending).resolves.toBe<UpdateOutcome>('installed');

		expect(installButton.disabled).toBe(true);
		expect(laterButton.disabled).toBe(true);
		expect(progressBlock.hidden).toBe(false);
		expect(status.textContent).toBe('Installing the update...');
		expect(processRelaunch).toHaveBeenCalledOnce();
		expect(updaterClose).not.toHaveBeenCalled();
	});

	it('shows progress percentages when the content length is known', async () => {
		let midDownloadStatus = '';
		let midDownloadValue = 0;
		vi.mocked(updaterCheck).mockResolvedValue(update);
		vi.mocked(updaterDownloadAndInstall).mockImplementation(
			async (_update: Update, onProgress?: (progress: UpdaterProgress) => void) => {
				onProgress?.({ bytesDownloaded: 2_097_152, contentLength: 4_194_304 });
				// Snapshot before install() overwrites the status label.
				midDownloadStatus = status.textContent ?? '';
				midDownloadValue = progressBar.value;
			}
		);
		const pending = checkForUpdate();
		await flush();

		installButton.click();
		await pending;

		expect(midDownloadValue).toBe(50);
		expect(midDownloadStatus).toBe('50%');
	});

	it('clamps the percentage at 100', async () => {
		let midDownloadValue = 0;
		vi.mocked(updaterCheck).mockResolvedValue(update);
		vi.mocked(updaterDownloadAndInstall).mockImplementation(
			async (_update: Update, onProgress?: (progress: UpdaterProgress) => void) => {
				onProgress?.({ bytesDownloaded: 9_000_000, contentLength: 4_194_304 });
				midDownloadValue = progressBar.value;
			}
		);
		const pending = checkForUpdate();
		await flush();

		installButton.click();
		await pending;

		expect(midDownloadValue).toBe(100);
	});

	it('shows a downloaded MiB count with an unknown content length', async () => {
		let midDownloadStatus = '';
		let midDownloadIndeterminate = false;
		vi.mocked(updaterCheck).mockResolvedValue(update);
		vi.mocked(updaterDownloadAndInstall).mockImplementation(
			async (_update: Update, onProgress?: (progress: UpdaterProgress) => void) => {
				onProgress?.({ bytesDownloaded: 3 * 1024 * 1024 });
				midDownloadStatus = status.textContent ?? '';
				midDownloadIndeterminate = !progressBar.hasAttribute('value');
			}
		);
		const pending = checkForUpdate();
		await flush();

		installButton.click();
		await pending;

		expect(midDownloadIndeterminate).toBe(true); // indeterminate bar
		expect(midDownloadStatus).toBe('3.0 MiB downloaded');
	});

	it('reports "failed", escalates the status and offers "Later" on an install error', async () => {
		vi.mocked(updaterCheck).mockResolvedValue(update);
		vi.mocked(updaterDownloadAndInstall).mockRejectedValue(
			new Error('download failed', { cause: new Error('signature mismatch') })
		);
		const pending = checkForUpdate();
		await flush();

		installButton.click();
		await expect(pending).resolves.toBe<UpdateOutcome>('failed');

		expect(status.getAttribute('role')).toBe('alert');
		expect(status.textContent).toBe('The update failed. Please try again later.');
		expect(progressBlock.hidden).toBe(false);
		expect(installButton.hidden).toBe(true);
		expect(laterButton.disabled).toBe(false);

		// The error and its cause are joined in the log ("outer <- inner").
		expect(vi.mocked(logError).mock.calls[0]?.[0]).toBe(
			'Update failed: download failed <- signature mismatch'
		);

		// "Later" closes the dialog.
		laterButton.click();
		expect(dialog.open).toBe(false);
	});
});
