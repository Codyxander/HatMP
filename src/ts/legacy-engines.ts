// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import $ from 'jquery';
import { logError, logInfo } from '@tauri/log';

type ReadyCallback = (jq: JQueryStatic) => void;

/** The part of `$.fn` this module swaps while the engine scripts load. */
interface ReadyHolder {
  ready: (this: JQuery<Document>, callback: ReadyCallback) => JQuery<Document>;
}

/**
 * Resolves once the age gate (a modal <dialog>) is closed, or at once when there is none.
 * The gate's own `close` listener re-opens it when age was not confirmed, so `open` is
 * checked again after each event.
 */
async function whenAgeConfirmed(): Promise<void> {
  const gate = document.getElementById('age-gate');
  if (!(gate instanceof HTMLDialogElement) || !gate.open) return;
  await new Promise<void>((resolve) => {
    const onClose = () => {
      if (gate.open) return;
      gate.removeEventListener('close', onClose);
      resolve();
    };
    gate.addEventListener('close', onClose);
  });
}

/**
 * Resolves when the player presses the home page's Play button, or at once when there is none.
 * The button is disabled until this is called, i.e. until the engine scripts are loaded.
 */
function whenPlayRequested(): Promise<void> {
  const button = document.getElementById('play-game');
  if (!(button instanceof HTMLButtonElement)) return Promise.resolve();
  button.disabled = false;
  return new Promise<void>((resolve) => {
    button.addEventListener('click', () => resolve(), { once: true });
  });
}

/**
 * Adds a classic (non-module) script. Resolves to false instead of rejecting so that one
 * missing file does not stop the others, as with plain <script> tags.
 */
function loadClassicScript(src: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const script = document.createElement('script');
    script.src = src;
    // Downloads run in parallel, execution follows insertion order.
    script.async = false;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.append(script);
  });
}

/**
 * Loads the legacy game engine (src/js/migrator/) as classic scripts, in the order of the
 * original page (original-js-loaded.txt). Must run after jQuery and jQuery UI are on window
 * and the page DOM exists; waits for the age gate to be confirmed.
 */
export async function loadLegacyEngine(): Promise<void> {
  if (!Reflect.get(globalThis, 'jQuery')) {
    throw new Error('loadLegacyEngine: jQuery must be on window before the engine loads');
  }
  await whenAgeConfirmed();
  const { LEGACY_SCRIPTS } = await import('virtual:legacy-engine');

  // In the original page every script ran before the DOM was ready, so the engine's
  // `$(document).ready(...)` callbacks all ran after the last script. Here the DOM is already
  // ready and jQuery 3 would fire each callback right after the script that registered it,
  // before the later scripts (rooms, etc.) exist. Hold them back and replay them in order.
  const fn = $.fn as unknown as ReadyHolder;
  const originalReady = fn.ready;
  const heldCallbacks: ReadyCallback[] = [];
  fn.ready = function holdReady(this: JQuery<Document>, callback: ReadyCallback): JQuery<Document> {
    heldCallbacks.push(callback);
    return this;
  };

  let results: boolean[];
  try {
    results = await Promise.all(LEGACY_SCRIPTS.map(loadClassicScript));
  } finally {
    fn.ready = originalReady;
  }

  // The scripts are in: the home page stays up until the player presses Play.
  await whenPlayRequested();

  // The game interface ships `hidden` in index.html. Show it before the engine starts: its ready
  // handlers measure elements (ratio, character container, text sizes), which are 0x0 while hidden.
  // The home page (`.settings-page`, min-height 100vh) would stay on top of it.
  // Its `display: flex` overrides the `hidden` attribute, hence the inline style.
  document.querySelector<HTMLElement>('.settings-page')?.style.setProperty('display', 'none');
  document.getElementById('game')?.removeAttribute('hidden');

  heldCallbacks.forEach((callback) => originalReady.call($(document), callback));

  const failed = LEGACY_SCRIPTS.filter((_, index) => !results.at(index));
  try {
    if (failed.length > 0) {
      await logError(`Legacy engine: ${failed.length} script(s) failed to load: ${failed.join(', ')}`);
    }
    await logInfo(`Legacy engine loaded (${LEGACY_SCRIPTS.length - failed.length}/${LEGACY_SCRIPTS.length} scripts)`);
  } catch {
    /* logging must never block the game */
  }
}
