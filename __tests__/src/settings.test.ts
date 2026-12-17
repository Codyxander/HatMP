// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { setupSettings } from '../../src/settings';

/**
 * src/settings.ts toggles between the home view and the Settings view.
 * These tests use jsdom and build the markup in document.body before each test.
 */

/** Minimal DOM builder to avoid innerHTML assignments (no-unsanitized rule). */
function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	attrs: Record<string, string | boolean> = {},
	children: Node[] = [],
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	for (const [name, value] of Object.entries(attrs)) {
		if (value === false) continue;
		node.setAttribute(name, value === true ? '' : value);
	}
	node.append(...children);
	return node;
}

interface MarkupOptions {
	homeView?: boolean;
	settingsView?: boolean;
	openButton?: boolean;
	backButton?: boolean;
	settingsHeading?: boolean;
}

/** Builds the two views with their buttons; each part can be omitted to test the missing-element paths. */
function buildMarkup({ homeView = true, settingsView = true, openButton = true, backButton = true, settingsHeading = true }: MarkupOptions = {}): void {
	if (homeView) {
		const home = el('div', { id: 'home-view' });
		if (openButton) home.append(el('button', { id: 'settings-open', type: 'button', 'aria-label': 'Open settings' }));
		document.body.append(home);
	}
	if (settingsView) {
		const settings = el('div', { id: 'settings-view', hidden: true });
		if (backButton) settings.append(el('button', { id: 'settings-back', type: 'button', 'aria-label': 'Back' }));
		if (settingsHeading) settings.append(el('h1', { id: 'settings-heading', tabindex: '-1' }, [document.createTextNode('Settings')]));
		document.body.append(settings);
	}
}

function getHomeView(): HTMLElement {
	return document.getElementById('home-view') as HTMLElement;
}

function getSettingsView(): HTMLElement {
	return document.getElementById('settings-view') as HTMLElement;
}

function getOpenButton(): HTMLButtonElement {
	return document.getElementById('settings-open') as HTMLButtonElement;
}

function getBackButton(): HTMLButtonElement {
	return document.getElementById('settings-back') as HTMLButtonElement;
}

function getHeading(): HTMLElement {
	return document.getElementById('settings-heading') as HTMLElement;
}

describe('setupSettings', () => {
	beforeEach(() => {
		document.body.replaceChildren();
		buildMarkup();
	});

	it('is a no-op at setup time: the settings view stays hidden', () => {
		setupSettings();

		expect(getHomeView().hidden).toBe(false);
		expect(getSettingsView().hidden).toBe(true);
	});

	it('opens the settings view on the open button click and focuses the heading', () => {
		setupSettings();

		getOpenButton().click();

		expect(getSettingsView().hidden).toBe(false);
		expect(getHomeView().hidden).toBe(true);
		expect(document.activeElement).toBe(getHeading());
	});

	it('closes the settings view on the back button click and focuses the open button', () => {
		setupSettings();
		getOpenButton().click();

		getBackButton().click();

		expect(getSettingsView().hidden).toBe(true);
		expect(getHomeView().hidden).toBe(false);
		expect(document.activeElement).toBe(getOpenButton());
	});

	it('closes the settings view on Escape when it is open', () => {
		setupSettings();
		getOpenButton().click();
		expect(getSettingsView().hidden).toBe(false);

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

		expect(getSettingsView().hidden).toBe(true);
		expect(getHomeView().hidden).toBe(false);
	});

	it('ignores Escape when the settings view is already closed', () => {
		setupSettings();

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

		expect(getSettingsView().hidden).toBe(true);
		expect(getHomeView().hidden).toBe(false);
		expect(document.activeElement).not.toBe(getOpenButton());
	});

	it('ignores other keys while the settings view is open', () => {
		setupSettings();
		getOpenButton().click();

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'escape', bubbles: true }));

		expect(getSettingsView().hidden).toBe(false);
	});

	it('supports repeated open/close cycles', () => {
		setupSettings();

		getOpenButton().click();
		getBackButton().click();
		getOpenButton().click();

		expect(getSettingsView().hidden).toBe(false);
		expect(getHomeView().hidden).toBe(true);

		getBackButton().click();

		expect(getSettingsView().hidden).toBe(true);
		expect(getHomeView().hidden).toBe(false);
	});

	it('is a no-op when the home view is missing', () => {
		document.body.replaceChildren();
		buildMarkup({ homeView: false });

		expect(() => setupSettings()).not.toThrow();

		// The open button lives inside the home view, so it is gone too: Escape must stay ineffective.
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

		expect(getSettingsView().hidden).toBe(true);
	});

	it('is a no-op when the settings view is missing', () => {
		document.body.replaceChildren();
		buildMarkup({ settingsView: false });

		expect(() => setupSettings()).not.toThrow();
		expect(() => getOpenButton().click()).not.toThrow();
	});

	it('is a no-op when the open button is missing', () => {
		document.body.replaceChildren();
		buildMarkup({ openButton: false });

		expect(() => setupSettings()).not.toThrow();
		expect(getSettingsView().hidden).toBe(true);
	});

	it('is a no-op when the back button is missing', () => {
		document.body.replaceChildren();
		buildMarkup({ backButton: false });

		expect(() => setupSettings()).not.toThrow();

		// Escape stays ineffective: no listener is registered when the markup is incomplete.
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(getSettingsView().hidden).toBe(true);
	});

	it('is a no-op when the settings heading is missing', () => {
		document.body.replaceChildren();
		buildMarkup({ settingsHeading: false });

		expect(() => setupSettings()).not.toThrow();
		expect(() => getOpenButton().click()).not.toThrow();
		expect(getSettingsView().hidden).toBe(true);
	});

	it('wires the views of an explicit root when one is passed', () => {
		document.body.replaceChildren();

		const root = document.implementation.createHTMLDocument();
		const home = el('div', { id: 'home-view' });
		home.append(el('button', { id: 'settings-open', type: 'button' }));
		const settings = el('div', { id: 'settings-view', hidden: true });
		settings.append(el('button', { id: 'settings-back', type: 'button' }));
		settings.append(el('h1', { id: 'settings-heading', tabindex: '-1' }));
		root.body.append(home, settings);

		setupSettings(root);

		(root.getElementById('settings-open') as HTMLButtonElement).click();

		expect((root.getElementById('settings-view') as HTMLElement).hidden).toBe(false);
		expect((root.getElementById('home-view') as HTMLElement).hidden).toBe(true);
	});

	it('listens for keydown on the root, so Escape reaches it from any child', () => {
		setupSettings();
		getOpenButton().click();

		// Dispatch from a descendant: the event bubbles up to the root listener.
		getBackButton().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

		expect(getSettingsView().hidden).toBe(true);
	});
});
