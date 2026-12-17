// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setupGameEntry } from '../../src/game-entry';

/**
 * src/game-entry.ts wires the Play button of the start screen to the game scene.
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

/** Builds the start screen: a settings-page containing the Play button, plus the game div. */
function buildStartScreen({ playButton = true, game = true } = {}): void {
	const page = el('div', { class: 'settings-page', id: 'start-screen' });
	if (playButton) page.append(el('button', { id: 'play-game', type: 'button', disabled: true }, [document.createTextNode('Play')]));
	if (game) document.body.append(el('div', { id: 'game', 'aria-hidden': 'true', hidden: true }));
	document.body.append(page);
}

function getPlayButton(): HTMLButtonElement {
	return document.getElementById('play-game') as HTMLButtonElement;
}

function getGame(): HTMLElement {
	return document.getElementById('game') as HTMLElement;
}

function getStartScreen(): HTMLElement {
	return document.getElementById('start-screen') as HTMLElement;
}

describe('setupGameEntry', () => {
	beforeEach(() => {
		document.body.replaceChildren();
		buildStartScreen();
	});

	it('enables the Play button and sets the aria wiring', () => {
		setupGameEntry();

		const playButton = getPlayButton();
		expect(playButton.disabled).toBe(false);
		expect(playButton.getAttribute('aria-controls')).toBe('game');
		expect(playButton.getAttribute('aria-expanded')).toBe('false');
	});

	it('does not change anything before the click', () => {
		setupGameEntry();

		expect(getGame().hidden).toBe(true);
		expect(getGame().getAttribute('aria-hidden')).toBe('true');
		expect(getStartScreen().hidden).toBe(false);
	});

	it('reveals the game and hides the start screen on click', () => {
		setupGameEntry();

		getPlayButton().click();

		expect(getGame().hidden).toBe(false);
		expect(getGame().hasAttribute('aria-hidden')).toBe(false);
		expect(getPlayButton().getAttribute('aria-expanded')).toBe('true');
		expect(getPlayButton().disabled).toBe(true);
		expect(getStartScreen().hidden).toBe(true);
	});

	it('registers the click listener once only', () => {
		setupGameEntry();

		// Remove a marker attribute the handler would restore on a second click.
		getPlayButton().click();
		getPlayButton().removeAttribute('aria-expanded');
		getPlayButton().disabled = false;

		getPlayButton().click();

		expect(getPlayButton().hasAttribute('aria-expanded')).toBe(false);
	});

	it('registers the listener with the once option on the play button itself', () => {
		const addEventListenerSpy = vi.spyOn(getPlayButton(), 'addEventListener');

		setupGameEntry();

		expect(addEventListenerSpy).toHaveBeenCalledTimes(1);
		expect(addEventListenerSpy).toHaveBeenCalledWith('click', expect.any(Function), { once: true });
	});

	it('leaves the start screen alone when it is missing from the page', () => {
		document.body.replaceChildren();
		document.body.append(el('button', { id: 'play-game', disabled: true }));
		document.body.append(el('div', { id: 'game', hidden: true }));

		setupGameEntry();

		expect(() => getPlayButton().click()).not.toThrow();
		expect(getGame().hidden).toBe(false);
	});

	it('is a no-op when the Play button is missing', () => {
		document.body.replaceChildren();
		document.body.append(el('div', { id: 'game', 'aria-hidden': 'true', hidden: true }));

		expect(() => setupGameEntry()).not.toThrow();
		expect(getGame().hidden).toBe(true);
		expect(getGame().getAttribute('aria-hidden')).toBe('true');
	});

	it('is a no-op when the game element is missing', () => {
		document.body.replaceChildren();
		document.body.append(el('button', { id: 'play-game', disabled: true }));

		setupGameEntry();

		const playButton = getPlayButton();
		expect(playButton.disabled).toBe(true);
		expect(playButton.hasAttribute('aria-controls')).toBe(false);
		expect(playButton.hasAttribute('aria-expanded')).toBe(false);

		playButton.click();
		expect(playButton.getAttribute('aria-expanded')).toBeNull();
	});

	it('is a no-op when the play button is not a button element', () => {
		document.body.replaceChildren();
		document.body.append(el('div', { id: 'play-game' }));
		document.body.append(el('div', { id: 'game', hidden: true }));

		expect(() => setupGameEntry()).not.toThrow();
		expect(getGame().hidden).toBe(true);
	});

	it('works when an explicit root is passed instead of the document', () => {
		const root = document.implementation.createHTMLDocument();
		const page = el('div', { class: 'settings-page', id: 'start-screen' });
		page.append(el('button', { id: 'play-game', type: 'button', disabled: true }));
		root.body.append(page);
		root.body.append(el('div', { id: 'game', 'aria-hidden': 'true', hidden: true }));

		expect(() => setupGameEntry(root)).not.toThrow();

		const playButton = root.getElementById('play-game') as HTMLButtonElement;
		expect(playButton.disabled).toBe(false);
		expect(playButton.getAttribute('aria-expanded')).toBe('false');

		playButton.click();
		expect((root.getElementById('game') as HTMLElement).hidden).toBe(false);
	});
});
