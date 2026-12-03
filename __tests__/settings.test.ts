// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { byId, mountHtml } from './helpers/dom.ts';
import { setupSettings } from '../src/settings.ts';

interface Elements {
  home: HTMLElement;
  settings: HTMLElement;
  open: HTMLElement;
  back: HTMLElement;
  heading: HTMLElement;
}

function mount(): Elements {
  mountHtml(`
    <div id="home-view"><button id="settings-open">Settings</button></div>
    <div id="settings-view" hidden><h2 id="settings-heading" tabindex="-1">Settings</h2><button id="settings-back">Back</button></div>`);
  return {
    home: byId('home-view'),
    settings: byId('settings-view'),
    open: byId('settings-open'),
    back: byId('settings-back'),
    heading: byId('settings-heading'),
  };
}

describe('setupSettings', () => {
  it('shows the settings view and focuses its heading on open', () => {
    const els = mount();
    setupSettings();
    els.open.click();
    expect(els.settings.hidden).toBe(false);
    expect(els.home.hidden).toBe(true);
    expect(document.activeElement).toBe(els.heading);
  });

  it('returns to the home view and focuses the open button on back', () => {
    const els = mount();
    setupSettings();
    els.open.click();
    els.back.click();
    expect(els.settings.hidden).toBe(true);
    expect(els.home.hidden).toBe(false);
    expect(document.activeElement).toBe(els.open);
  });

  it('closes on Escape only while the settings view is open', () => {
    const els = mount();
    setupSettings();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(els.home.hidden).toBe(false);
    els.open.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(els.settings.hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(els.settings.hidden).toBe(true);
  });

  it('does nothing when an element is missing', () => {
    mountHtml('<div id="home-view"></div>');
    const addEventListener = vi.spyOn(document, 'addEventListener');
    expect(() => setupSettings()).not.toThrow();
    expect(addEventListener).not.toHaveBeenCalled();
  });
});
