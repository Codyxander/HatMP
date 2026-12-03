// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * Replaces the body of the jsdom document with a static HTML fixture. The fixtures are literals
 * written in the tests, never user input; parsing them with DOMParser avoids assigning `innerHTML`.
 */
export function mountHtml(html: string): void {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.body.replaceChildren(...Array.from(parsed.body.childNodes));
}

/**
 * jsdom has no `<dialog>` behaviour: gives `showModal()` and `close()` the part of the real one the
 * app relies on (the `open` attribute and the `close` event). Call it once, in a jsdom test file.
 */
export function polyfillDialog(): void {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement): void {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement): void {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

/** Returns the element with this id, failing the test loudly when the fixture lacks it. */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id} in the test fixture`);
  return element as T;
}
