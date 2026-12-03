// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { byId, mountHtml } from '../helpers/dom.ts';
import {
  hideSyncScreen,
  showSyncError,
  showSyncScreen,
  updateSyncProgress,
} from '../../src/ts/sync-screen.ts';

const HALF = 50;
const THIRD_ROUNDED = 33;
const BYTES = 200;
const PART = 100;
const THIRD_PART = 66;
const FULL = 100;

beforeEach(() => {
  mountHtml(`
    <div id="asset-sync-screen" hidden>
      <output id="asset-sync-message" role="alert">old</output>
      <progress id="asset-sync-progress-bar" max="100" value="0"></progress>
      <p id="asset-sync-percent">0%</p>
      <button type="button" id="asset-sync-retry"></button>
    </div>`);
});

describe('showSyncScreen', () => {
  it('reveals the screen with the downloading message and no retry button', () => {
    showSyncScreen();
    const screen = byId('asset-sync-screen');
    expect(screen.hidden).toBe(false);
    expect(screen.style.display).toBe('flex');
    expect(byId('asset-sync-retry').hidden).toBe(true);
    expect(byId('asset-sync-message').textContent).toBe('Downloading assets...');
  });

  it('drops the alert role left by a previous error', () => {
    showSyncScreen();
    expect(byId('asset-sync-message').hasAttribute('role')).toBe(false);
  });
});

describe('hideSyncScreen', () => {
  it('hides the screen', () => {
    showSyncScreen();
    hideSyncScreen();
    expect(byId('asset-sync-screen').hidden).toBe(true);
    expect(byId('asset-sync-screen').style.display).toBe('none');
  });
});

describe('updateSyncProgress', () => {
  it('shows the rounded percentage on the bar and on the label', () => {
    updateSyncProgress({ completedBytes: PART, totalBytes: BYTES });
    expect(byId<HTMLProgressElement>('asset-sync-progress-bar').value).toBe(HALF);
    expect(byId('asset-sync-percent').textContent).toBe(`${HALF}%`);
    updateSyncProgress({ completedBytes: THIRD_PART, totalBytes: BYTES });
    expect(byId('asset-sync-percent').textContent).toBe(`${THIRD_ROUNDED}%`);
  });

  it('shows 0% instead of dividing by a zero total', () => {
    updateSyncProgress({ completedBytes: PART, totalBytes: 0 });
    expect(byId('asset-sync-percent').textContent).toBe('0%');
  });

  it('reaches 100% when everything is downloaded', () => {
    updateSyncProgress({ completedBytes: BYTES, totalBytes: BYTES });
    expect(byId<HTMLProgressElement>('asset-sync-progress-bar').value).toBe(FULL);
  });

  it('fails loudly when the markup is missing', () => {
    mountHtml('<div></div>');
    expect(() => updateSyncProgress({ completedBytes: 1, totalBytes: 1 })).toThrow('asset-sync-progress-bar');
  });
});

describe('showSyncError', () => {
  it('announces the error and wires the retry button', () => {
    const onRetry = vi.fn();
    showSyncError('Network down', onRetry);
    const message = byId('asset-sync-message');
    expect(message.textContent).toBe('Network down');
    expect(message.getAttribute('role')).toBe('alert');
    const retry = byId('asset-sync-retry');
    expect(retry.hidden).toBe(false);
    retry.click();
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
