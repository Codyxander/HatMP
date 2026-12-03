// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/log
 * @description Thin wrapper around `@tauri-apps/plugin-log` on native, backed
 * by `console.*` in a plain browser tab. Prefer these wrappers over
 * `console.*` directly in application code so the call site never needs to
 * know which platform it's running on.
 */
import { isTauri } from '@tauri-apps/api/core';
import { trace, debug, info, warn, error } from '@tauri-apps/plugin-log';

/**
 * Typed error thrown by any `tauri/log` wrapper function.
 * The original Tauri error (or the underlying `console.*` error on web) is
 * preserved on the `cause` property.
 */
export class LogError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'LogError';
  }
}

/**
 * Logs a TRACE-level message (finest granularity, disabled in release
 * builds). On native, routed through the Tauri log plugin; on web, falls
 * back to `console.debug`.
 *
 * @param message - Message to log
 * @throws {LogError} If the log call fails
 */
export async function logTrace(message: string): Promise<void> {
  if (!isTauri()) {
    try {
      console.debug(message);
    } catch (err) {
      throw new LogError('logTrace: failed', err);
    }
    return;
  }
  try {
    await trace(message);
  } catch (err) {
    throw new LogError('logTrace: failed', err);
  }
}

/**
 * Logs a DEBUG-level message. On native, routed through the Tauri log
 * plugin; on web, falls back to `console.debug`.
 *
 * @param message - Message to log
 * @throws {LogError} If the log call fails
 */
export async function logDebug(message: string): Promise<void> {
  if (!isTauri()) {
    try {
      console.debug(message);
    } catch (err) {
      throw new LogError('logDebug: failed', err);
    }
    return;
  }
  try {
    await debug(message);
  } catch (err) {
    throw new LogError('logDebug: failed', err);
  }
}

/**
 * Logs an INFO-level message. On native, routed through the Tauri log
 * plugin; on web, falls back to `console.info`.
 *
 * @param message - Message to log
 * @throws {LogError} If the log call fails
 */
export async function logInfo(message: string): Promise<void> {
  if (!isTauri()) {
    try {
      console.info(message);
    } catch (err) {
      throw new LogError('logInfo: failed', err);
    }
    return;
  }
  try {
    await info(message);
  } catch (err) {
    throw new LogError('logInfo: failed', err);
  }
}

/**
 * Logs a WARN-level message. On native, routed through the Tauri log
 * plugin; on web, falls back to `console.warn`.
 *
 * @param message - Message to log
 * @throws {LogError} If the log call fails
 */
export async function logWarn(message: string): Promise<void> {
  if (!isTauri()) {
    try {
      console.warn(message);
    } catch (err) {
      throw new LogError('logWarn: failed', err);
    }
    return;
  }
  try {
    await warn(message);
  } catch (err) {
    throw new LogError('logWarn: failed', err);
  }
}

/**
 * Logs an ERROR-level message. On native, routed through the Tauri log
 * plugin; on web, falls back to `console.error`.
 *
 * @param message - Message to log
 * @throws {LogError} If the log call fails
 */
export async function logError(message: string): Promise<void> {
  if (!isTauri()) {
    try {
      console.error(message);
    } catch (err) {
      throw new LogError('logError: failed', err);
    }
    return;
  }
  try {
    await error(message);
  } catch (err) {
    throw new LogError('logError: failed', err);
  }
}
