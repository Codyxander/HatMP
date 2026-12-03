// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appLocalDataDir, join } from '@tauri-apps/api/path';
import { exists, mkdir, readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { warn } from '@tauri-apps/plugin-log';
import {
  ManifestError,
  diffPacks,
  fetchRemoteManifest,
  getAssetsBaseUrl,
  getAssetsDir,
  readLocalState,
  resolvePackDescriptor,
  writeLocalState,
  type Pack,
  type RemoteManifest,
} from '../../src/ts/manifestIO.ts';

const BASE = 'https://cdn.test';
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const STATE_PATH = '/appdata/assets/state.json';
const VERSION_1 = 1;
const VERSION_2 = 2;
const SIZE = 10;
const INDENT = 2;

function pack(id: string, version = VERSION_1, extra: Partial<Pack> = {}): Pack {
  return { id, version, path: `${id}.pack`, url: `${BASE}/${id}`, sha256: `sha-${id}`, size: SIZE, ...extra };
}

function stubFetch(response: Response | Error): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn();
  if (response instanceof Error) fetchMock.mockRejectedValue(response);
  else fetchMock.mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const jsonResponse = (body: unknown, status = HTTP_OK): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  vi.stubEnv('VITE_ASSETS_BASE_URL', BASE);
  vi.mocked(join).mockImplementation((...parts: string[]) => Promise.resolve(parts.join('/')));
  vi.mocked(appLocalDataDir).mockResolvedValue('/appdata');
  vi.mocked(warn).mockResolvedValue(undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('ManifestError', () => {
  it('keeps an Error cause, wraps anything else and records the status', () => {
    const cause = new Error('root');
    expect(new ManifestError('m', cause).cause).toBe(cause);
    expect(new ManifestError('m', 'text').cause.message).toBe('text');
    const error = new ManifestError('m', undefined, HTTP_NOT_FOUND);
    expect(error).toMatchObject({ name: 'ManifestError', status: HTTP_NOT_FOUND });
  });
});

describe('getAssetsBaseUrl / getAssetsDir', () => {
  it('reads VITE_ASSETS_BASE_URL', () => {
    expect(getAssetsBaseUrl()).toBe(BASE);
  });

  it('puts the assets under the app local data dir', async () => {
    await expect(getAssetsDir()).resolves.toBe('/appdata/assets');
  });
});

describe('fetchRemoteManifest', () => {
  it('downloads <base>/manifest.json', async () => {
    const fetchMock = stubFetch(jsonResponse({ packs: [pack('a')] }));
    const manifest = await fetchRemoteManifest();
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/manifest.json`, undefined);
    expect(manifest.packs.map((p) => p.id)).toEqual(['a']);
  });

  it('fails without a base URL', async () => {
    await expect(fetchRemoteManifest('')).rejects.toThrow('VITE_ASSETS_BASE_URL');
  });

  it('wraps a network failure', async () => {
    stubFetch(new Error('offline'));
    await expect(fetchRemoteManifest()).rejects.toMatchObject({ name: 'ManifestError' });
  });

  it('reports the HTTP status of a failed response', async () => {
    stubFetch(new Response('', { status: HTTP_NOT_FOUND }));
    await expect(fetchRemoteManifest()).rejects.toMatchObject({ status: HTTP_NOT_FOUND });
  });

  it('drops packs whose id could pollute prototypes, and logs it', async () => {
    const ids = ['ok', '__proto__', 'constructor', 'prototype'];
    const body = `{"packs":[${ids.map((id) => `{"id":"${id}","version":1}`).join(',')}]}`;
    stubFetch(new Response(body, { status: HTTP_OK }));
    const manifest = await fetchRemoteManifest();
    expect(manifest.packs.map((p) => p.id)).toEqual(['ok']);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('unsafe id'));
  });
});

describe('readLocalState / writeLocalState', () => {
  it('returns a fresh state when state.json does not exist', async () => {
    vi.mocked(exists).mockResolvedValue(false);
    await expect(readLocalState()).resolves.toEqual({ packs: {} });
  });

  it('parses the saved state', async () => {
    const state = { packs: { a: { version: VERSION_1, sha256: 'x', installedAt: 'now' } } };
    vi.mocked(exists).mockResolvedValue(true);
    vi.mocked(readTextFile).mockResolvedValue(JSON.stringify(state));
    await expect(readLocalState()).resolves.toEqual(state);
    expect(exists).toHaveBeenCalledWith(STATE_PATH, undefined);
  });

  it('falls back to a fresh state, with a warning, when the file is corrupt', async () => {
    vi.mocked(exists).mockResolvedValue(true);
    vi.mocked(readTextFile).mockResolvedValue('{broken');
    await expect(readLocalState()).resolves.toEqual({ packs: {} });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('corrupt'));
  });

  it('creates the assets directory and writes indented JSON', async () => {
    vi.mocked(mkdir).mockResolvedValue(undefined);
    vi.mocked(writeTextFile).mockResolvedValue(undefined);
    const state = { packs: {} };
    await writeLocalState(state);
    expect(mkdir).toHaveBeenCalledWith('/appdata/assets', { recursive: true });
    expect(writeTextFile).toHaveBeenCalledWith(STATE_PATH, JSON.stringify(state, null, INDENT), undefined);
  });
});

describe('diffPacks', () => {
  const remote: RemoteManifest = { packs: [pack('a'), pack('b', VERSION_2), pack('c')] };

  it('returns the packs that are missing or at another version', () => {
    const local = {
      packs: {
        a: { version: VERSION_1, sha256: '', installedAt: '' },
        b: { version: VERSION_1, sha256: '', installedAt: '' },
      },
    };
    expect(diffPacks(remote, local).map((p) => p.id)).toEqual(['b', 'c']);
  });

  it('returns nothing when everything is up to date', () => {
    const local = {
      packs: Object.fromEntries(
        remote.packs.map((p) => [p.id, { version: p.version, sha256: '', installedAt: '' }]),
      ),
    };
    expect(diffPacks(remote, local)).toEqual([]);
  });
});

describe('resolvePackDescriptor', () => {
  const android = { url: `${BASE}/android`, sha256: 'sha-android', size: 1 };

  it('uses the Android variant on Android when there is one', () => {
    expect(resolvePackDescriptor(pack('a', VERSION_1, { android }), 'android')).toBe(android);
  });

  it('falls back to the pack itself otherwise', () => {
    const withAndroid = pack('a', VERSION_1, { android });
    expect(resolvePackDescriptor(withAndroid, 'windows')).toBe(withAndroid);
    const plain = pack('b');
    expect(resolvePackDescriptor(plain, 'android')).toBe(plain);
  });
});
