// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { byId, mountHtml, polyfillDialog } from '../helpers/dom.ts';

const hoisted = vi.hoisted(() => {
  const originalReady = function originalReady(this: unknown, callback: (jq: unknown) => void): unknown {
    callback(jq);
    return this;
  };
  const jq = Object.assign(
    vi.fn(() => ({})),
    { fn: { ready: originalReady } },
  );
  return { jq, originalReady, scripts: ['a.js', 'bad.js', 'c.js'] };
});

vi.mock('jquery', () => ({ default: hoisted.jq }));
vi.mock('virtual:legacy-engine', () => ({ LEGACY_SCRIPTS: hoisted.scripts }));

const { loadLegacyEngine } = await import('../../src/ts/legacy-engines.ts');

const LOADED = 2;
const TOTAL = 3;
const loadedSources: string[] = [];

/** jsdom never fetches scripts: report each one as loaded, or failed when its name says so. */
function fakeScriptLoading(): void {
  vi.spyOn(HTMLHeadElement.prototype, 'append').mockImplementation((...nodes: Array<Node | string>) => {
    nodes.forEach((node) => {
      const script = node as HTMLScriptElement;
      loadedSources.push(script.src);
      queueMicrotask(() => (script.src.includes('bad') ? script.onerror?.(new Event('error')) : script.onload?.(new Event('load'))));
    });
  });
}

function mount({ gate = false, play = true }: { gate?: boolean; play?: boolean } = {}): void {
  mountHtml(`
    <div class="settings-page"></div>
    <dialog id="age-gate" ${gate ? 'open' : ''}></dialog>
    <div id="game" hidden></div>
    ${play ? '<button id="play-game" disabled>Play</button>' : ''}`);
}

beforeEach(() => {
  polyfillDialog();
  loadedSources.length = 0;
  fakeScriptLoading();
  vi.stubGlobal('jQuery', hoisted.jq);
  hoisted.jq.fn.ready = hoisted.originalReady;
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('loadLegacyEngine', () => {
  it('refuses to run without jQuery on the window', async () => {
    vi.stubGlobal('jQuery', undefined);
    mount();
    await expect(loadLegacyEngine()).rejects.toThrow('jQuery must be on window');
  });

  it('loads every script, in order, and starts the game only when Play is pressed', async () => {
    mount();
    const readyCallback = vi.fn();
    const loading = loadLegacyEngine();
    await vi.waitFor(() => expect(byId<HTMLButtonElement>('play-game').disabled).toBe(false));
    expect(loadedSources.map((src) => src.split('/').at(-1))).toEqual(hoisted.scripts);

    // $(function) calls made while the classic scripts run are held back...
    expect(byId('game').hidden).toBe(true);
    byId('play-game').click();
    await loading;
    expect(byId('game').hasAttribute('hidden')).toBe(false);
    expect(document.querySelector<HTMLElement>('.settings-page')?.style.display).toBe('none');
    expect(readyCallback).not.toHaveBeenCalled();
  });

  it('holds ready callbacks registered by the scripts, then runs them at Play', async () => {
    mount();
    const callback = vi.fn();
    vi.spyOn(HTMLHeadElement.prototype, 'append').mockImplementation((...nodes: Array<Node | string>) => {
      nodes.forEach((node) => {
        const script = node as HTMLScriptElement;
        // A classic script that registers a ready callback while it runs:
        hoisted.jq.fn.ready.call({}, callback);
        queueMicrotask(() => script.onload?.(new Event('load')));
      });
    });
    const loading = loadLegacyEngine();
    await vi.waitFor(() => expect(byId<HTMLButtonElement>('play-game').disabled).toBe(false));
    expect(callback).not.toHaveBeenCalled();
    byId('play-game').click();
    await loading;
    expect(callback).toHaveBeenCalledTimes(hoisted.scripts.length);
    expect(callback).toHaveBeenCalledWith(hoisted.jq);
  });

  it('puts the original ready function back once the scripts are loaded', async () => {
    mount();
    const loading = loadLegacyEngine();
    await vi.waitFor(() => expect(byId<HTMLButtonElement>('play-game').disabled).toBe(false));
    expect(hoisted.jq.fn.ready).toBe(hoisted.originalReady);
    byId('play-game').click();
    await loading;
  });

  it('starts at once when the page has no Play button', async () => {
    mount({ play: false });
    await loadLegacyEngine();
    expect(byId('game').hasAttribute('hidden')).toBe(false);
  });

  it('waits for the age gate to be confirmed before loading anything', async () => {
    mount({ gate: true, play: false });
    const loading = loadLegacyEngine();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadedSources).toHaveLength(0);
    byId<HTMLDialogElement>('age-gate').close();
    await loading;
    expect(loadedSources).toHaveLength(TOTAL);
  });

  it('logs the scripts that failed to load and the final count', async () => {
    mount({ play: false });
    await loadLegacyEngine();
    expect(console.error).toHaveBeenCalledWith('Legacy engine: 1 script(s) failed to load: bad.js');
    expect(console.info).toHaveBeenCalledWith(`Legacy engine loaded (${LOADED}/${TOTAL} scripts)`);
  });

  it('does not fail when logging fails', async () => {
    mount({ play: false });
    vi.mocked(console.error).mockImplementation(() => {
      throw new Error('console broken');
    });
    await expect(loadLegacyEngine()).resolves.toBeUndefined();
  });
});
