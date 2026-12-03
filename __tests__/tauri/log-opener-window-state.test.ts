// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { describe, expect, it, vi } from 'vitest';
import { isTauri } from '@tauri-apps/api/core';
import { debug, error, info, trace, warn } from '@tauri-apps/plugin-log';
import { openPath, openUrl, revealItemInDir } from '@tauri-apps/plugin-opener';
import { platform } from '@tauri-apps/plugin-os';
import { StateFlags as PluginStateFlags, restoreStateCurrent, saveWindowState } from '@tauri-apps/plugin-window-state';
import { LogError, logDebug, logError, logInfo, logTrace, logWarn } from '../../src/tauri/log.ts';
import { OpenerError, openerOpenPath, openerOpenUrl, openerRevealItemInDir } from '../../src/tauri/opener.ts';
import {
  StateFlags,
  WindowStateError,
  hasWindowState,
  windowStateRestore,
  windowStateSave,
} from '../../src/tauri/window-state.ts';

const failure = new Error('nope');

describe('@tauri/log', () => {
  const levels = [
    { name: 'logTrace', log: logTrace, method: 'debug', plugin: trace },
    { name: 'logDebug', log: logDebug, method: 'debug', plugin: debug },
    { name: 'logInfo', log: logInfo, method: 'info', plugin: info },
    { name: 'logWarn', log: logWarn, method: 'warn', plugin: warn },
    { name: 'logError', log: logError, method: 'error', plugin: error },
  ] as const;

  it.each(levels)('$name writes to console.$method outside Tauri', async ({ log, method }) => {
    const spy = vi.spyOn(console, method).mockImplementation(() => undefined);
    await log('message');
    expect(spy).toHaveBeenCalledWith('message');
  });

  it.each(levels)('$name uses the plugin inside Tauri', async ({ log, plugin }) => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(plugin).mockResolvedValue(undefined);
    await log('message');
    expect(plugin).toHaveBeenCalledWith('message');
  });

  it.each(levels)('$name wraps failures in a LogError', async ({ name, log, method, plugin }) => {
    vi.spyOn(console, method).mockImplementation(() => {
      throw failure;
    });
    await expect(log('m')).rejects.toBeInstanceOf(LogError);
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(plugin).mockRejectedValue(failure);
    const caught = await log('m').catch((e: unknown) => e);
    expect(caught).toMatchObject({ name: 'LogError', cause: failure });
    expect((caught as Error).message).toContain(name);
  });
});

describe('@tauri/opener', () => {
  it('opens a URL in a new window outside Tauri', async () => {
    const open = vi.fn().mockReturnValue({});
    vi.stubGlobal('open', open);
    await openerOpenUrl('https://x.test');
    expect(open).toHaveBeenCalledWith('https://x.test', '_blank', 'noopener,noreferrer');
  });

  it('reports a popup blocked by the browser', async () => {
    vi.stubGlobal('open', vi.fn().mockReturnValue(null));
    const caught = await openerOpenUrl('https://x.test').catch((e: unknown) => e);
    expect(caught).toBeInstanceOf(OpenerError);
    expect(((caught as OpenerError).cause as Error).message).toContain('blocked');
  });

  it('delegates to the plugin inside Tauri', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(openUrl).mockResolvedValue(undefined);
    await openerOpenUrl('https://x.test', 'firefox');
    expect(openUrl).toHaveBeenCalledWith('https://x.test', 'firefox');
  });

  it('opens and reveals paths, wrapping failures', async () => {
    vi.mocked(openPath).mockResolvedValue(undefined);
    vi.mocked(revealItemInDir).mockResolvedValue(undefined);
    await openerOpenPath('/a', 'code');
    await openerRevealItemInDir('/a');
    expect(openPath).toHaveBeenCalledWith('/a', 'code');
    expect(revealItemInDir).toHaveBeenCalledWith('/a');

    vi.mocked(openPath).mockRejectedValue(failure);
    vi.mocked(revealItemInDir).mockRejectedValue(failure);
    await expect(openerOpenPath('/a')).rejects.toBeInstanceOf(OpenerError);
    await expect(openerRevealItemInDir('/a')).rejects.toMatchObject({ cause: failure });
  });
});

describe('@tauri/window-state', () => {
  it('is available on desktop Tauri only', () => {
    vi.mocked(isTauri).mockReturnValue(false);
    expect(hasWindowState()).toBe(false);
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(platform).mockReturnValue('windows');
    expect(hasWindowState()).toBe(true);
    vi.mocked(platform).mockReturnValue('android');
    expect(hasWindowState()).toBe(false);
    vi.mocked(platform).mockReturnValue('ios');
    expect(hasWindowState()).toBe(false);
  });

  it('re-exports the plugin flags', () => {
    expect(StateFlags).toBe(PluginStateFlags);
  });

  it('does nothing outside desktop Tauri', async () => {
    await windowStateRestore();
    await windowStateSave();
    expect(restoreStateCurrent).not.toHaveBeenCalled();
    expect(saveWindowState).not.toHaveBeenCalled();
  });

  it('restores and saves with ALL flags by default, or the given flags', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(platform).mockReturnValue('linux');
    await windowStateRestore();
    await windowStateSave(StateFlags.SIZE);
    expect(restoreStateCurrent).toHaveBeenCalledWith(StateFlags.ALL);
    expect(saveWindowState).toHaveBeenCalledWith(StateFlags.SIZE);
  });

  it('wraps failures in a WindowStateError', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(platform).mockReturnValue('linux');
    vi.mocked(restoreStateCurrent).mockRejectedValue(failure);
    vi.mocked(saveWindowState).mockRejectedValue(failure);
    await expect(windowStateRestore()).rejects.toBeInstanceOf(WindowStateError);
    await expect(windowStateSave()).rejects.toMatchObject({ cause: failure });
  });
});
