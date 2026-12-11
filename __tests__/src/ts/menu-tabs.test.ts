// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { initMenuTabs } from '@ts/menu-tabs';

/**
 * initMenuTabs wires the WAI-ARIA tabs pattern inside #menu_parent: click and
 * arrow/Home/End keys activate tabs, panels toggle `hidden`, and a
 * `menutabchange` CustomEvent carries data-menu.
 */

let tablist: HTMLElement;
let tab1: HTMLElement;
let tab2: HTMLElement;
let panel1: HTMLElement;
let panel2: HTMLElement;

function buildDom(): void {
	const menu = document.createElement('div');
	menu.id = 'menu_parent';

	tablist = document.createElement('div');
	tablist.setAttribute('role', 'tablist');

	tab1 = document.createElement('button');
	tab1.setAttribute('role', 'tab');
	tab1.id = 'tab-main';
	tab1.setAttribute('aria-controls', 'panel-main');
	tab1.setAttribute('aria-selected', 'true');
	tab1.dataset.menu = 'main';
	tab1.textContent = 'Game';

	tab2 = document.createElement('button');
	tab2.setAttribute('role', 'tab');
	tab2.id = 'tab-options';
	tab2.setAttribute('aria-controls', 'panel-options');
	tab2.setAttribute('aria-selected', 'false');
	tab2.dataset.menu = 'options';
	tab2.textContent = 'Options';

	tablist.append(tab1, tab2);

	panel1 = document.createElement('div');
	panel1.id = 'panel-main';
	panel2 = document.createElement('div');
	panel2.id = 'panel-options';
	panel2.hidden = true;

	menu.append(tablist, panel1, panel2);
	document.body.appendChild(menu);
}

function key(keyValue: string, target: Element): KeyboardEvent {
	const event = new KeyboardEvent('keydown', { key: keyValue, bubbles: true, cancelable: true });
	target.dispatchEvent(event);
	return event;
}

beforeEach(() => {
	buildDom();
	initMenuTabs();
});

afterEach(() => {
	document.body.innerHTML = '';
});

describe('initMenuTabs — initial state', () => {
	it('activates the tab marked aria-selected="true"', () => {
		expect(tab1.getAttribute('aria-selected')).toBe('true');
		expect(tab2.getAttribute('aria-selected')).toBe('false');
		expect(tab1.classList.contains('menu-tab-active')).toBe(true);
		expect(tab2.classList.contains('menu-tab-active')).toBe(false);
	});

	it('puts only the selected tab in the tab order (roving tabindex)', () => {
		expect(tab1.tabIndex).toBe(0);
		expect(tab2.tabIndex).toBe(-1);
	});

	it('shows the selected panel and hides the others', () => {
		expect(panel1.hidden).toBe(false);
		expect(panel2.hidden).toBe(true);
	});

	it('falls back to the first tab when none is marked selected', () => {
		document.body.innerHTML = '';
		buildDom();
		tab1.setAttribute('aria-selected', 'false');
		initMenuTabs();
		expect(tab1.getAttribute('aria-selected')).toBe('true');
		expect(panel2.hidden).toBe(true);
	});

	it('is safe to call without the menu markup', () => {
		document.body.innerHTML = '';
		expect(() => initMenuTabs()).not.toThrow();
	});

	it('is safe to call with an empty tablist', () => {
		document.body.innerHTML = '';
		buildDom();
		tablist.innerHTML = '';
		expect(() => initMenuTabs()).not.toThrow();
	});
});

describe('click activation', () => {
	it('activates the clicked tab', () => {
		tab2.click();
		expect(tab2.getAttribute('aria-selected')).toBe('true');
		expect(tab1.getAttribute('aria-selected')).toBe('false');
		expect(tab1.classList.contains('menu-tab-active')).toBe(false);
		expect(panel1.hidden).toBe(true);
		expect(panel2.hidden).toBe(false);
	});

	it('dispatches menutabchange with the tab data-menu', () => {
		const listener = vi.fn();
		tablist.addEventListener('menutabchange', listener);
		tab2.click();
		expect(listener).toHaveBeenCalledOnce();
		const event = listener.mock.calls[0]?.[0] as CustomEvent<{ menu?: string }>;
		expect(event.detail.menu).toBe('options');
	});

	it('does not dispatch menutabchange on clicks outside a tab', () => {
		const listener = vi.fn();
		tablist.addEventListener('menutabchange', listener);
		tablist.click(); // target is the tablist itself, closest('[role="tab"]') is null
		expect(listener).not.toHaveBeenCalled();
	});
});

describe('keyboard activation', () => {
	it('moves to the next tab with ArrowRight and focuses it', () => {
		tab1.focus();
		key('ArrowRight', tab1);
		expect(tab2.getAttribute('aria-selected')).toBe('true');
		expect(document.activeElement).toBe(tab2);
		expect(key('ArrowRight', tab1).defaultPrevented).toBe(true);
	});

	it('wraps around from the last tab with ArrowRight', () => {
		tab2.focus();
		key('ArrowRight', tab2);
		expect(tab1.getAttribute('aria-selected')).toBe('true');
	});

	it('wraps around from the first tab with ArrowLeft', () => {
		tab1.focus();
		key('ArrowLeft', tab1);
		expect(tab2.getAttribute('aria-selected')).toBe('true');
		expect(document.activeElement).toBe(tab2);
	});

	it('jumps to the first tab with Home and the last with End', () => {
		tab1.focus();
		key('End', tab1);
		expect(tab2.getAttribute('aria-selected')).toBe('true');
		key('Home', tab2);
		expect(tab1.getAttribute('aria-selected')).toBe('true');
	});

	it('ignores other keys and does not preventDefault them', () => {
		tab1.focus();
		const event = key('a', tab1);
		expect(event.defaultPrevented).toBe(false);
		expect(tab1.getAttribute('aria-selected')).toBe('true');
	});

	it('ignores keydown when no tab has focus', () => {
		(document.activeElement as HTMLElement)?.blur();
		key('ArrowRight', tablist);
		expect(tab1.getAttribute('aria-selected')).toBe('true');
	});
});

describe('edge cases', () => {
	it('tolerates a tab whose panel id points nowhere', () => {
		document.body.innerHTML = '';
		buildDom();
		panel2.id = 'does-not-exist';
		expect(() => initMenuTabs()).not.toThrow();
		tab2.click();
		expect(tab2.getAttribute('aria-selected')).toBe('true');
		// panel2 cannot be hidden (id gone), panel1 still hides as usual.
		expect(panel1.hidden).toBe(true);
	});

	it('supports several tablists under #menu_parent', () => {
		document.body.innerHTML = '';
		buildDom();
		const second = document.createElement('div');
		second.setAttribute('role', 'tablist');
		const extra = document.createElement('button');
		extra.setAttribute('role', 'tab');
		extra.setAttribute('aria-selected', 'true');
		second.appendChild(extra);
		tablist.parentElement?.appendChild(second);

		tab2.click();
		// The second tablist is independent: its own tab stays selected.
		expect(extra.getAttribute('aria-selected')).toBe('true');
	});
});
