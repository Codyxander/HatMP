// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { initAgeGate } from '@ts/age-gate';
import { processExit } from '@tauri/process';
import { mockIsTauri } from '../../setup.js';
import { installDialogPolyfill } from '../../helpers/dialog.ts';

/**
 * initAgeGate wires the #age-gate native <dialog>: "adult" reveals the app,
 * "minor" quits the Tauri process (or shows a static fallback outside Tauri).
 * The dialog must be non-dismissable (cancel prevented, close reopens).
 */

installDialogPolyfill();

vi.mock('@tauri/process', () => ({
	processExit: vi.fn(),
}));

let gate: HTMLDialogElement;
let adultButton: HTMLButtonElement;
let minorButton: HTMLButtonElement;
let mainContent: HTMLElement;

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function buildDom(): void {
	gate = document.createElement('dialog');
	gate.id = 'age-gate';
	gate.setAttribute('open', ''); // index.html ships the dialog open

	adultButton = document.createElement('button');
	adultButton.id = 'age-gate-adult';
	minorButton = document.createElement('button');
	minorButton.id = 'age-gate-minor';
	gate.append(adultButton, minorButton);

	mainContent = document.createElement('div');
	mainContent.id = 'main-content';
	mainContent.tabIndex = -1;

	document.body.append(gate, mainContent);
}

beforeEach(() => {
	buildDom();
	vi.mocked(processExit).mockResolvedValue(undefined);
	mockIsTauri.mockReturnValue(false);
});

afterEach(() => {
	document.body.innerHTML = '';
});

describe('initAgeGate', () => {
	it('is a no-op when the gate markup is absent', () => {
		document.body.innerHTML = '';
		expect(() => initAgeGate()).not.toThrow();
	});

	it('is a no-op when a button is missing', () => {
		minorButton.remove();
		expect(() => initAgeGate()).not.toThrow();
		expect(gate.hasAttribute('open')).toBe(true);
	});

	it('reopens the gate as a modal (drops the shipped `open` attribute first)', () => {
		initAgeGate();
		expect(gate.open).toBe(true);
	});

	it('prevents dismissal via the cancel event (Esc)', () => {
		initAgeGate();
		const event = new Event('cancel', { cancelable: true });
		gate.dispatchEvent(event);
		expect(event.defaultPrevented).toBe(true);
		expect(gate.open).toBe(true);
	});

	it('reopens as a modal after a close event that was not a confirmation', () => {
		initAgeGate();
		// A real close drops `open` before the close event fires.
		gate.removeAttribute('open');
		const showModal = vi.spyOn(gate, 'showModal');
		gate.dispatchEvent(new Event('close'));
		expect(showModal).toHaveBeenCalledTimes(1);
		expect(gate.open).toBe(true);
	});

	describe('adult button', () => {
		it('closes the gate for good and focuses the main content', () => {
			initAgeGate();
			adultButton.click();
			expect(gate.open).toBe(false);

			// A late close event must NOT reopen it once confirmed.
			gate.dispatchEvent(new Event('close'));
			expect(gate.open).toBe(false);

			expect(document.activeElement).toBe(mainContent);
		});
	});

	describe('minor button', () => {
		it('disables both buttons', () => {
			initAgeGate();
			minorButton.click();
			expect(adultButton.disabled).toBe(true);
			expect(minorButton.disabled).toBe(true);
		});

		it('exits the Tauri process when running inside Tauri', async () => {
			mockIsTauri.mockReturnValue(true);
			initAgeGate();
			minorButton.click();
			await flush();

			expect(processExit).toHaveBeenCalledWith(0);
			// No fallback screen: the process is gone.
			expect(gate.querySelector('.age-gate-fallback-message')).toBeNull();
		});

		it('shows the static fallback screen outside Tauri and focuses it', async () => {
			mockIsTauri.mockReturnValue(false);
			initAgeGate();
			minorButton.click();
			await flush();

			const message = gate.querySelector('.age-gate-fallback-message');
			expect(message).not.toBeNull();
			expect(message?.textContent).toBe(
				'You must be an adult to play this game. Please close this window.'
			);
			expect(document.activeElement).toBe(message);
			expect(gate.children).toHaveLength(1); // previous content was cleared
		});

		it('shows the fallback screen when the Tauri exit fails', async () => {
			mockIsTauri.mockReturnValue(true);
			vi.mocked(processExit).mockRejectedValue(new Error('exit failed'));
			initAgeGate();
			minorButton.click();
			await flush();

			expect(processExit).toHaveBeenCalledOnce();
			expect(gate.querySelector('.age-gate-fallback-message')).not.toBeNull();
		});
	});
});
