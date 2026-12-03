// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/keep-screen-on
 * @description Keeps the screen on during long-running operations (e.g. the
 * initial game asset download) via two independent, best-effort mechanisms:
 * the browser's native Screen Wake Lock API (`navigator.wakeLock`), and —
 * on Android — a native plugin that sets `FLAG_KEEP_SCREEN_ON` on the
 * window directly. Neither mechanism throws: a failure in one is logged
 * and the other is still attempted, since losing the screen lock should
 * never block the operation it's protecting.
 */
import { tauriInvoke } from './core.ts';
import { logWarn } from './log.ts';

/**
 * Typed error thrown by keep-screen-on wrapper functions.
 * The original error is preserved on the `cause` property.
 */
export class KeepScreenOnError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'KeepScreenOnError';
  }
}

/**
 * @param err
 */
function errMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err) ?? Object.prototype.toString.call(err);
  } catch {
    // Circular references or non-serializable values
    return Object.prototype.toString.call(err);
  }
}

/**
 * Fire-and-forget WARN log. A failing logger must never break the wake-lock
 * logic, so its rejection is swallowed here.
 * @param message
 */
function warn(message: string) {
  logWarn(message).catch(() => { });
}

let sentinel: WakeLockSentinel | null = null;
let wantLock = false;
let visibilityListenerInstalled = false;

async function requestWebLock() {
  try {
    sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => {
      sentinel = null;
      if (wantLock) {
        void requestWebLock();
      }
    });
  } catch (err) {
    warn(`keepScreenOn: web wake lock request failed: ${errMessage(err)}`);
  }
}

async function requestNativeLock() {
  try {
    await tauriInvoke('plugin:keep-screen-on|acquire');
  } catch (err) {
    warn(`keepScreenOn: native wake lock request failed: ${errMessage(err)}`);
  }
}

function installVisibilityListener() {
  if (visibilityListenerInstalled) {
    return;
  }
  visibilityListenerInstalled = true;
  document.addEventListener('visibilitychange', () => {
    if (wantLock && document.visibilityState === 'visible' && !sentinel) {
      void requestWebLock();
    }
  });
}

/**
 * Requests a screen wake lock via every available mechanism. Best-effort:
 * never throws, even if every mechanism fails.
 */
export async function keepScreenOn(): Promise<void> {
  wantLock = true;
  installVisibilityListener();
  await Promise.all([requestWebLock(), requestNativeLock()]);
}

/**
 * Releases the active screen wake lock(s), if any. Best-effort: never throws.
 */
export async function keepScreenOff(): Promise<void> {
  wantLock = false;
  if (sentinel) {
    const activeSentinel = sentinel;
    sentinel = null;
    try {
      await activeSentinel.release();
    } catch (err) {
      warn(
        `keepScreenOff: failed to release web wake lock: ${errMessage(err)}`
      );
    }
  }
  try {
    await tauriInvoke('plugin:keep-screen-on|release');
  } catch (err) {
    warn(
      `keepScreenOff: failed to release native wake lock: ${errMessage(err)}`
    );
  }
}
