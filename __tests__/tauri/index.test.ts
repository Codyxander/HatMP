// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { describe, expect, it, vi } from 'vitest';
import * as tauri from '../../src/tauri/index.ts';

vi.mock('@tauri-apps/plugin-updater', () => ({ check: vi.fn() }));

describe('@tauri barrel', () => {
  it.each([
    'tauriInvoke',
    'downloadAndExtractPack',
    'pathJoin',
    'eventListen',
    'logInfo',
    'storeGet',
    'dialogAsk',
    'fsReadText',
    'httpFetch',
    'notificationSend',
    'openerOpenUrl',
    'osPlatform',
    'processExit',
    'windowStateRestore',
    'keepScreenOn',
    'updaterCheck',
  ])('exports %s', (name) => {
    expect(typeof tauri[name as keyof typeof tauri]).toBe('function');
  });

  it('exports every error class of the wrappers', () => {
    const errors = Object.entries(tauri).filter(([name]) => /^[A-Z]\w*Error$/.test(name));
    expect(errors.map(([name]) => name).sort()).toEqual([
      'AssetSyncError',
      'CoreError',
      'DialogError',
      'EventError',
      'FsError',
      'HttpError',
      'KeepScreenOnError',
      'LogError',
      'NotificationError',
      'OpenerError',
      'OsError',
      'PathError',
      'ProcessError',
      'StoreError',
      'UpdaterError',
      'WindowStateError',
    ]);
  });
});
