// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { describe, expect, it, vi } from 'vitest';
import { isTauri } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { fetch as tauriFetch } from '@tauri-apps/plugin-http';
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { HttpError, httpFetch } from '../../src/tauri/http.ts';
import { EventError, eventEmit, eventListen } from '../../src/tauri/event.ts';
import {
  NotificationError,
  notificationIsPermissionGranted,
  notificationRequestPermission,
  notificationSend,
} from '../../src/tauri/notification.ts';

const failure = new Error('nope');

describe('@tauri/http', () => {
  it('uses the browser fetch outside Tauri', async () => {
    const response = new Response('ok');
    const browserFetch = vi.fn().mockResolvedValue(response);
    vi.stubGlobal('fetch', browserFetch);
    await expect(httpFetch('https://x.test/a', { method: 'POST' })).resolves.toBe(response);
    expect(browserFetch).toHaveBeenCalledWith('https://x.test/a', { method: 'POST' });
    expect(tauriFetch).not.toHaveBeenCalled();
  });

  it('uses the plugin fetch inside Tauri', async () => {
    const response = new Response('ok');
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(tauriFetch).mockResolvedValue(response);
    await expect(httpFetch('https://x.test/a')).resolves.toBe(response);
    expect(tauriFetch).toHaveBeenCalledWith('https://x.test/a', undefined);
  });

  it('wraps a network failure in an HttpError naming the URL', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(failure));
    const error = await httpFetch('https://x.test/a').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ cause: failure });
    expect((error as Error).message).toContain('https://x.test/a');
  });
});

describe('@tauri/event', () => {
  it('registers a listener and returns the unlisten function', async () => {
    const unlisten = vi.fn();
    const handler = vi.fn();
    vi.mocked(listen).mockResolvedValue(unlisten);
    await expect(eventListen('ready', handler)).resolves.toBe(unlisten);
    expect(listen).toHaveBeenCalledWith('ready', handler);
  });

  it('emits an event with its payload', async () => {
    vi.mocked(emit).mockResolvedValue(undefined);
    await eventEmit('save', { slot: 1 });
    expect(emit).toHaveBeenCalledWith('save', { slot: 1 });
  });

  it('wraps failures in an EventError', async () => {
    vi.mocked(listen).mockRejectedValue(failure);
    vi.mocked(emit).mockRejectedValue(failure);
    await expect(eventListen('ready', vi.fn())).rejects.toBeInstanceOf(EventError);
    await expect(eventEmit('save')).rejects.toMatchObject({ name: 'EventError', cause: failure });
  });
});

describe('@tauri/notification', () => {
  it('sends a notification', () => {
    notificationSend({ title: 'Hi' });
    expect(sendNotification).toHaveBeenCalledWith({ title: 'Hi' });
  });

  it('reads and requests the permission', async () => {
    vi.mocked(isPermissionGranted).mockResolvedValue(true);
    vi.mocked(requestPermission).mockResolvedValue('denied');
    await expect(notificationIsPermissionGranted()).resolves.toBe(true);
    await expect(notificationRequestPermission()).resolves.toBe('denied');
  });

  it('wraps failures in a NotificationError', async () => {
    vi.mocked(sendNotification).mockImplementation(() => {
      throw failure;
    });
    vi.mocked(isPermissionGranted).mockRejectedValue(failure);
    vi.mocked(requestPermission).mockRejectedValue(failure);
    expect(() => notificationSend({ title: 'Hi' })).toThrow(NotificationError);
    await expect(notificationIsPermissionGranted()).rejects.toBeInstanceOf(NotificationError);
    await expect(notificationRequestPermission()).rejects.toMatchObject({ cause: failure });
  });
});
