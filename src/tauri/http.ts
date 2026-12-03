// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/http
 * @description Thin wrapper around `@tauri-apps/plugin-http` on native (which
 * bypasses webview CORS/network restrictions, scoped by the `http:default`
 * capability), backed by the browser's native `fetch()` in a plain browser
 * tab, where no such restriction — or bypass — exists.
 */
import { isTauri } from '@tauri-apps/api/core';
import { fetch as tauriFetch } from '@tauri-apps/plugin-http';

export class HttpError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'HttpError';
  }
}

/**
 * Performs an HTTP request. Behaves like the browser `fetch()` API on both
 * platforms: check `response.ok` and call `.json()`/`.arrayBuffer()` as
 * needed. Only a request that fails to complete at all (network error,
 * blocked by capability scope on native) throws — HTTP error statuses do not.
 *
 * @param url
 * @param options
 * @throws {HttpError} If the underlying request fails to complete
 */
export async function httpFetch(url: string, options?: RequestInit): Promise<Response> {
  try {
    return isTauri()
      ? await tauriFetch(url, options)
      : await fetch(url, options);
  } catch (err) {
    throw new HttpError(`httpFetch: failed for "${url}"`, err);
  }
}
