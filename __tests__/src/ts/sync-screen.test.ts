// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
	showSyncScreen,
	hideSyncScreen,
	updateSyncProgress,
	showSyncError,
} from '@ts/sync-screen';

/**
 * sync-screen drives the #asset-sync-screen blocking overlay: show/hide,
 * percentage progress on a <progress> bar, and a fatal error with a Retry
 * button. Missing or mistyped elements must fail loudly with the ID.
 */

let screen: HTMLElement;
let bar: HTMLProgressElement;
let percent: HTMLElement;
let message: HTMLElement;
let retry: HTMLButtonElement;

function buildDom(): void {
	screen = document.createElement('div');
	screen.id = 'asset-sync-screen';
	screen.hidden = true;

	bar = document.createElement('progress');
	bar.id = 'asset-sync-progress-bar';
	bar.max = 100; // jsdom's <progress> defaults to max=1 and would clamp the value
	percent = document.createElement('span');
	percent.id = 'asset-sync-percent';
	message = document.createElement('output');
	message.id = 'asset-sync-message';
	retry = document.createElement('button');
	retry.id = 'asset-sync-retry';
	retry.hidden = true;

	screen.append(bar, percent, message, retry);
	document.body.appendChild(screen);
}

beforeEach(() => {
	buildDom();
});

afterEach(() => {
	document.body.innerHTML = '';
});

describe('element guards', () => {
	it('throws a TypeError naming the missing element', () => {
		document.body.innerHTML = '';
		expect(() => showSyncScreen()).toThrow(TypeError);
		expect(() => showSyncScreen()).toThrow('#asset-sync-screen is missing or is not a HTMLElement');
	});

	it('throws when the progress bar is not a <progress>', () => {
		const fake = document.createElement('div');
		fake.id = 'asset-sync-progress-bar';
		screen.replaceChild(fake, bar);
		expect(() => updateSyncProgress({ completedBytes: 1, totalBytes: 2 })).toThrow(
			'#asset-sync-progress-bar is missing or is not a HTMLProgressElement'
		);
	});

	it('throws when the retry button is not a button', () => {
		const fake = document.createElement('span');
		fake.id = 'asset-sync-retry';
		screen.replaceChild(fake, retry);
		expect(() => showSyncScreen()).toThrow('#asset-sync-retry is missing or is not a HTMLButtonElement');
	});
});

describe('showSyncScreen', () => {
	it('reveals the screen, hides retry and resets the message', () => {
		message.setAttribute('role', 'alert');
		message.textContent = 'stale error';

		showSyncScreen();

		expect(screen.hidden).toBe(false);
		expect(screen.style.display).toBe('flex');
		expect(retry.hidden).toBe(true);
		expect(message.hasAttribute('role')).toBe(false);
		expect(message.textContent).toBe('Downloading assets...');
	});
});

describe('hideSyncScreen', () => {
	it('hides the screen', () => {
		showSyncScreen();
		hideSyncScreen();
		expect(screen.hidden).toBe(true);
		expect(screen.style.display).toBe('none');
	});
});

describe('updateSyncProgress', () => {
	it('shows the rounded percentage', () => {
		updateSyncProgress({ completedBytes: 50, totalBytes: 200 });
		expect(bar.value).toBe(25);
		expect(percent.textContent).toBe('25%');
	});

	it('rounds to the nearest percent', () => {
		updateSyncProgress({ completedBytes: 2, totalBytes: 3 });
		expect(percent.textContent).toBe('67%');
	});

	it('clamps to 0% when totalBytes is 0', () => {
		updateSyncProgress({ completedBytes: 42, totalBytes: 0 });
		expect(bar.value).toBe(0);
		expect(percent.textContent).toBe('0%');
	});

	it('shows 100% on completion', () => {
		updateSyncProgress({ completedBytes: 500, totalBytes: 500 });
		expect(percent.textContent).toBe('100%');
	});
});

describe('showSyncError', () => {
	it('escalates to role=alert, shows the retry button and wires it', () => {
		const onRetry = vi.fn();
		showSyncError('Disk full', onRetry);

		expect(message.getAttribute('role')).toBe('alert');
		expect(message.textContent).toBe('Disk full');
		expect(retry.hidden).toBe(false);

		expect(retry.onclick).toBe(onRetry);
		retry.click();
		expect(onRetry).toHaveBeenCalledOnce();
	});

	it('replaces a previous retry handler', () => {
		const first = vi.fn();
		const second = vi.fn();
		showSyncError('one', first);
		showSyncError('two', second);
		expect(message.textContent).toBe('two');
		retry.click();
		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledOnce();
	});
});
