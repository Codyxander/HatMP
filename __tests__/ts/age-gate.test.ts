// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isTauri } from '@tauri-apps/api/core';
import { exit } from '@tauri-apps/plugin-process';
import { byId, mountHtml, polyfillDialog } from '../helpers/dom.ts';
import { initAgeGate } from '../../src/ts/age-gate.ts';

/** Long enough for the queued `close` event of the first `close()` call to be dispatched. */
const LATE_EVENT_DELAY_MS = 10;
const FALLBACK_TEXT = 'You must be an adult to play this game. Please close this window.';

function mount(): void {
  mountHtml(`
    <main id="main-content" tabindex="-1"></main>
    <dialog id="age-gate" open>
      <button type="button" id="age-gate-adult">I am of age</button>
      <button type="button" id="age-gate-minor">I am a minor</button>
    </dialog>`);
}

beforeEach(() => {
  polyfillDialog();
  vi.spyOn(globalThis, 'close').mockImplementation(() => undefined);
});

describe('initAgeGate', () => {
  it('opens the gate as a modal', () => {
    mount();
    initAgeGate();
    expect(byId<HTMLDialogElement>('age-gate').open).toBe(true);
  });

  it('does nothing when the markup is incomplete', () => {
    mountHtml('<dialog id="age-gate"></dialog>');
    expect(() => initAgeGate()).not.toThrow();
    expect(byId<HTMLDialogElement>('age-gate').open).toBe(false);
  });

  it('cannot be dismissed with Escape', () => {
    mount();
    initAgeGate();
    const cancel = new Event('cancel', { cancelable: true });
    byId('age-gate').dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
  });

  it('reopens when it is closed without confirming', () => {
    mount();
    initAgeGate();
    const gate = byId<HTMLDialogElement>('age-gate');
    gate.close();
    expect(gate.open).toBe(true);
  });

  // Real browsers queue the `close` event (it fires after the current task) and `showModal()` throws
  // on a dialog that is already open; the shared polyfill does neither, which hid this regression.
  it('does not reopen an already open modal when the initial close event arrives late', async () => {
    mount();
    const gate = byId<HTMLDialogElement>('age-gate');
    gate.showModal = function showModal(this: HTMLDialogElement): void {
      if (this.hasAttribute('open')) {
        throw new DOMException('already open', 'InvalidStateError');
      }
      this.setAttribute('open', '');
    };
    gate.close = function close(this: HTMLDialogElement): void {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      setTimeout(() => this.dispatchEvent(new Event('close')), 0);
    };
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent): void => {
      errors.push(event.error);
      event.preventDefault();
    };
    globalThis.addEventListener('error', onError);

    initAgeGate();
    await new Promise((resolve) => setTimeout(resolve, LATE_EVENT_DELAY_MS));

    globalThis.removeEventListener('error', onError);
    expect(errors).toEqual([]);
    expect(gate.open).toBe(true);
  });

  it('closes for good and focuses the content once the player confirms', () => {
    mount();
    initAgeGate();
    byId('age-gate-adult').click();
    expect(byId<HTMLDialogElement>('age-gate').open).toBe(false);
    expect(document.activeElement).toBe(byId('main-content'));
  });
});

describe('initAgeGate when the player is a minor', () => {
  it('disables both buttons and shows the fallback message in a browser', () => {
    mount();
    initAgeGate();
    const adult = byId<HTMLButtonElement>('age-gate-adult');
    const minor = byId<HTMLButtonElement>('age-gate-minor');
    minor.click();
    expect(adult.disabled).toBe(true);
    expect(minor.disabled).toBe(true);
    const message = document.querySelector('.age-gate-fallback-message');
    expect(message?.textContent).toBe(FALLBACK_TEXT);
    expect(document.activeElement).toBe(message);
    expect(globalThis.close).toHaveBeenCalledOnce();
  });

  it('survives a browser that refuses to close the window', () => {
    vi.mocked(globalThis.close).mockImplementation(() => {
      throw new Error('scripts may only close windows they opened');
    });
    mount();
    initAgeGate();
    expect(() => byId('age-gate-minor').click()).not.toThrow();
  });

  it('quits the app inside Tauri', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(exit).mockResolvedValue(undefined);
    mount();
    initAgeGate();
    byId('age-gate-minor').click();
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
    expect(document.querySelector('.age-gate-fallback-message')).toBeNull();
  });

  it('falls back to the message when the app cannot quit', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(exit).mockRejectedValue(new Error('denied'));
    mount();
    initAgeGate();
    byId('age-gate-minor').click();
    await vi.waitFor(() =>
      expect(document.querySelector('.age-gate-fallback-message')?.textContent).toBe(FALLBACK_TEXT),
    );
  });
});
