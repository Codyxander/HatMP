// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { byId, mountHtml } from '../helpers/dom.ts';
import { initMenuTabs } from '../../src/ts/menu-tabs.ts';

function mount(selected?: string): HTMLElement[] {
  const attr = (id: string): string => (id === selected ? 'true' : 'false');
  mountHtml(`
    <div id="menu_parent">
      <div role="tablist">
        <button role="tab" id="t1" data-menu="one" aria-controls="p1" aria-selected="${attr('t1')}"></button>
        <button role="tab" id="t2" data-menu="two" aria-controls="p2" aria-selected="${attr('t2')}"></button>
        <button role="tab" id="t3" data-menu="three" aria-controls="p3" aria-selected="${attr('t3')}"></button>
      </div>
      <div id="p1"></div><div id="p2"></div><div id="p3"></div>
    </div>
    <div role="tablist"><button role="tab" id="outside"></button></div>`);
  return ['t1', 't2', 't3'].map((id) => byId(id));
}

const press = (key: string): void => {
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};

describe('initMenuTabs', () => {
  it('activates the first tab by default and hides the other panels', () => {
    const [t1, t2] = mount();
    initMenuTabs();
    expect(t1?.getAttribute('aria-selected')).toBe('true');
    expect(t1?.classList.contains('menu-tab-active')).toBe(true);
    expect(t1?.tabIndex).toBe(0);
    expect(t2?.tabIndex).toBe(-1);
    expect(document.getElementById('p1')?.hidden).toBe(false);
    expect(document.getElementById('p2')?.hidden).toBe(true);
  });

  it('keeps the tab that is already marked selected', () => {
    const [, t2] = mount('t2');
    initMenuTabs();
    expect(t2?.getAttribute('aria-selected')).toBe('true');
    expect(document.getElementById('p1')?.hidden).toBe(true);
  });

  it('ignores tablists outside #menu_parent', () => {
    mount();
    initMenuTabs();
    expect(document.getElementById('outside')?.hasAttribute('aria-selected')).toBe(false);
  });

  it('switches tab on click and emits menutabchange with the menu name', () => {
    const [, t2] = mount();
    initMenuTabs();
    const tablist = t2?.parentElement as HTMLElement;
    const listener = vi.fn();
    tablist.addEventListener('menutabchange', listener);
    t2?.click();
    expect(t2?.getAttribute('aria-selected')).toBe('true');
    expect(document.getElementById('p2')?.hidden).toBe(false);
    expect((listener.mock.calls[0]?.[0] as CustomEvent).detail).toEqual({ menu: 'two' });
  });

  it('moves with the arrow keys, wrapping around, and with Home and End', () => {
    const [t1, t2, t3] = mount();
    initMenuTabs();
    t1?.focus();
    press('ArrowRight');
    expect(document.activeElement).toBe(t2);
    press('End');
    expect(document.activeElement).toBe(t3);
    press('ArrowRight');
    expect(document.activeElement).toBe(t1);
    press('ArrowLeft');
    expect(document.activeElement).toBe(t3);
    press('Home');
    expect(document.activeElement).toBe(t1);
  });

  it('leaves other keys alone', () => {
    const [t1] = mount();
    initMenuTabs();
    t1?.focus();
    const event = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
    t1?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('does nothing for an empty tablist', () => {
    mountHtml('<div id="menu_parent"><div role="tablist"></div></div>');
    expect(() => initMenuTabs()).not.toThrow();
  });
});
