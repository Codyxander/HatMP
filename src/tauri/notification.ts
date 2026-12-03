// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/notification
 * @description Thin wrapper around `@tauri-apps/plugin-notification`.
 * Provides typed error boundaries for system notification operations.
 */
import {
  sendNotification,
  isPermissionGranted,
  requestPermission,
} from '@tauri-apps/plugin-notification';

/**
 * Typed error thrown by any `tauri/notification` wrapper function.
 * The original Tauri error is preserved on the `cause` property.
 */
export class NotificationError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'NotificationError';
  }
}

/**
 * Sends a system notification. The underlying `sendNotification` is synchronous —
 * no `await` is performed internally, but errors are still caught and wrapped.
 *
 * @param options - Notification options (title, body, icon…)
 * @throws {NotificationError} If the notification cannot be sent
 */
export function notificationSend(options: import('@tauri-apps/plugin-notification').Options): void {
  try {
    sendNotification(options);
  } catch (err) {
    throw new NotificationError('notificationSend: failed', err);
  }
}

/**
 * Checks whether the user has granted notification permission.
 *
 * @returns `true` if permission is already granted
 * @throws {NotificationError} If the permission check fails
 */
export async function notificationIsPermissionGranted(): Promise<boolean> {
  try {
    return await isPermissionGranted();
  } catch (err) {
    throw new NotificationError(
      'notificationIsPermissionGranted: failed',
      err
    );
  }
}

/**
 * Prompts the user to grant notification permission.
 *
 * @returns The permission status after the prompt
 * @throws {NotificationError} If the permission request fails
 */
export async function notificationRequestPermission(): Promise<'granted'|'denied'|'default'> {
  try {
    return await requestPermission();
  } catch (err) {
    throw new NotificationError(
      'notificationRequestPermission: failed',
      err
    );
  }
}
