// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module errMessage
 * @description Turns any thrown value into a readable string — never the
 * default `[object Object]` that `String(value)` gives for plain objects.
 */

/**
 * @param {unknown} err
 * @returns {string}
 */
export function errMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err === null) return 'null';
  if (err === undefined) return 'undefined';
  if (typeof err === 'object') {
    try {
      const serialized = JSON.stringify(err);
      return serialized ?? Object.prototype.toString.call(err);
    } catch {
      return Object.prototype.toString.call(err);
    }
  }
  if (
    typeof err === 'string' ||
    typeof err === 'number' ||
    typeof err === 'boolean' ||
    typeof err === 'bigint' ||
    typeof err === 'symbol'
  ) {
    return err.toString();
  }
  return Object.prototype.toString.call(err);
}
