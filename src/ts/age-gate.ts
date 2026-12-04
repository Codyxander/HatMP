// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { isTauri } from '@tauri-apps/api/core';
import { processExit } from '@tauri/process.ts';

/**
 * Wires the age-verification gate declared in index.html (a native modal <dialog>).
 * Clicking "I am of age" reveals the app; clicking "I am a minor" exits the
 * Tauri process, or — when running outside Tauri (e.g. `pnpm dev` in a plain
 * browser tab, which has no Rust backend to talk to) — falls back to a
 * static "close this tab" screen.
 */
export function initAgeGate(): void {
  const gate = document.getElementById('age-gate') as HTMLDialogElement | null;
  const adultButton = document.getElementById('age-gate-adult') as HTMLButtonElement | null;
  const minorButton = document.getElementById('age-gate-minor') as HTMLButtonElement | null;
  const mainContent = document.getElementById('main-content');

  if (!gate || !adultButton || !minorButton) return;

  // index.html ships the dialog with `open` so the gate blocks the page even
  // before this script runs; reopen it as a modal (inert background, focus trap).
  // `showModal()` throws on a dialog that has `open`, so the attribute is dropped by hand rather than
  // with `close()`: that one queues a `close` event, which the listener below would receive after the
  // modal is back, and its `showModal()` would throw again (InvalidStateError).
  gate.removeAttribute('open');
  gate.showModal();

  let confirmed = false;

  // The gate must not be dismissable (Esc / close request) without confirming age.
  gate.addEventListener('cancel', (event) => event.preventDefault());
  gate.addEventListener('close', () => {
    if (!confirmed && gate.isConnected) gate.showModal();
  });

  adultButton.addEventListener('click', () => {
    confirmed = true;
    gate.close();
    mainContent?.focus();
  });

  minorButton.addEventListener('click', () => {
    adultButton.disabled = true;
    minorButton.disabled = true;
    void quitGame(gate);
  });
}

/** Exits the Tauri process, or shows the static fallback screen when there is nothing to exit. */
async function quitGame(gate: HTMLElement): Promise<void> {
  if (!isTauri()) {
    showQuitFallback(gate);
    return;
  }

  try {
    await processExit(0);
  } catch {
    showQuitFallback(gate);
  }
}

function showQuitFallback(gate: HTMLElement): void {
  gate.replaceChildren();

  const message = document.createElement('p');
  message.className = 'age-gate-fallback-message';
  message.textContent = 'You must be an adult to play this game. Please close this window.';
  gate.appendChild(message);
  message.tabIndex = -1;
  message.focus();

  try {
    globalThis.close();
  } catch {
    // Browsers refuse to close tabs/windows they didn't open via script — expected outside Tauri.
  }
}
