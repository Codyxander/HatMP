// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander


interface SyncProgress {
  completedBytes: number;
  totalBytes: number;
}

const PERCENT_MAX = 100;

// These IDs are all static elements always present in index.html (never
// conditionally rendered). A missing one is a markup bug, so fail loudly with
// the ID instead of letting a `null` surface far from its cause.
function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) {
    throw new TypeError(`sync-screen: #${id} is missing or is not a ${type.name}`);
  }
  return element;
}

const screen = () => byId('asset-sync-screen', HTMLElement);
const bar = () => byId('asset-sync-progress-bar', HTMLProgressElement);
const percentLabel = () => byId('asset-sync-percent', HTMLElement);
const messageLabel = () => byId('asset-sync-message', HTMLElement);
const retryButton = () => byId('asset-sync-retry', HTMLButtonElement);

export function showSyncScreen(): void {
  const el = screen();
  el.hidden = false;
  el.style.display = 'flex';
  retryButton().hidden = true;
  const message = messageLabel();
  message.removeAttribute('role');
  message.textContent = 'Downloading assets...';
}

export function hideSyncScreen(): void {
  const el = screen();
  el.hidden = true;
  el.style.display = 'none';
}

export function updateSyncProgress({ completedBytes, totalBytes }: SyncProgress): void {
  const percent =
    totalBytes > 0 ? Math.round((completedBytes / totalBytes) * PERCENT_MAX) : 0;
  bar().value = percent;
  percentLabel().textContent = `${percent}%`;
}

export function showSyncError(message: string, onRetry: () => void): void {
  // Escalated to role="alert" (assertive) because this is the one fatal,
  // blocking failure path — the surrounding <output> defaults to its
  // native implicit "status" (polite) role the rest of the time.
  const label = messageLabel();
  label.setAttribute('role', 'alert');
  label.textContent = message;
  const button = retryButton();
  button.hidden = false;
  button.onclick = onRetry;
}
