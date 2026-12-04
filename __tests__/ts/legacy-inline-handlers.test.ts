// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  installLegacyInlineHandlers,
  neutralizeInlineHandlers,
} from '../../src/ts/legacy-inline-handlers.ts';

const ROOM_ID = 3;
const FALLBACK_URL = 'https://cdn.test/images/room/b.jpg';
const ROOM3_NEXT =
  '<button class="intro-button" onclick="invoker.invoke(3, \'btnclick\', 0)">Next</button>';
const BG_TAG =
  `<img src="./images/room/a.jpg" style="width:1px;" onerror="this.onerror=null;this.src='${FALLBACK_URL}';"/>`;

/** Test fixtures only: the markup comes from the constants above, never from user input. */
function setBody(html: string): void {
  // eslint-disable-next-line no-unsanitized/property -- fixed test fixture
  document.body.innerHTML = html;
}

describe('neutralizeInlineHandlers', () => {
  it('turns an invoker.invoke onclick into an inert data attribute', () => {
    const out = neutralizeInlineHandlers(ROOM3_NEXT);
    expect(out).not.toContain('onclick');
    expect(out).toContain('data-legacy-invoke="3,\'btnclick\',0"');
  });

  it('turns the image fallback onerror into an inert data attribute', () => {
    const out = neutralizeInlineHandlers(BG_TAG);
    expect(out).not.toContain('onerror');
    expect(out).toContain(`data-legacy-fallback="${FALLBACK_URL}"`);
  });

  it('leaves markup without inline handlers untouched', () => {
    const html = '<div class="x"><button type="button">Ok</button></div>';
    expect(neutralizeInlineHandlers(html)).toBe(html);
  });

  it('leaves an unknown handler alone instead of guessing what it does', () => {
    const html = '<button onclick="alert(1)">x</button>';
    expect(neutralizeInlineHandlers(html)).toBe(html);
  });
});

describe('installLegacyInlineHandlers', () => {
  afterEach(() => {
    setBody('');
    Reflect.deleteProperty(globalThis, 'invoker');
  });

  function fakeJQuery(): { htmlPrefilter: (html: string) => string } {
    return { htmlPrefilter: (html: string) => html };
  }

  it('calls invoker.invoke with the parsed arguments when the button is clicked', () => {
    const invoke = vi.fn();
    Object.assign(globalThis, { invoker: { invoke } });
    const jq = fakeJQuery();
    const uninstall = installLegacyInlineHandlers({ jQuery: jq });

    setBody(jq.htmlPrefilter(ROOM3_NEXT));
    document.querySelector('button')?.click();

    expect(invoke).toHaveBeenCalledExactlyOnceWith(ROOM_ID, 'btnclick', 0);
    uninstall();
  });

  it('swaps in the fallback image once when the first one fails', () => {
    const jq = fakeJQuery();
    const uninstall = installLegacyInlineHandlers({ jQuery: jq });

    setBody(jq.htmlPrefilter(BG_TAG));
    const img = document.querySelector('img');
    img?.dispatchEvent(new Event('error'));

    expect(img?.getAttribute('src')).toBe(FALLBACK_URL);
    expect(img?.hasAttribute('data-legacy-fallback')).toBe(false);
    uninstall();
  });

  it('stops rewriting and listening once uninstalled', () => {
    const invoke = vi.fn();
    Object.assign(globalThis, { invoker: { invoke } });
    const jq = fakeJQuery();
    const uninstall = installLegacyInlineHandlers({ jQuery: jq });
    uninstall();

    expect(jq.htmlPrefilter(ROOM3_NEXT)).toBe(ROOM3_NEXT);
    setBody('<button data-legacy-invoke="3,\'btnclick\',0">x</button>');
    document.querySelector('button')?.click();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('throws a clear error when jQuery is missing', () => {
    expect(() => installLegacyInlineHandlers({ jQuery: undefined })).toThrow('jQuery');
  });
});
