// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { errMessage } from './err-message.ts';
import { httpFetch } from '@tauri/http';
import { pathAppLocalDataDir, pathJoin } from '@tauri/path';
import { fsReadText, fsWriteText, fsExists, fsMkdir } from '@tauri/fs';
import { logWarn } from '@tauri/log';

export interface PackDescriptor {
  url: string;
  sha256: string;
  size: number;
}

export interface Pack extends PackDescriptor {
  id: string;
  version: number;
  path: string;
  loose?: boolean;
  android?: PackDescriptor;
}

export interface RemoteManifest {
  packs: Pack[];
}

export interface InstalledPack {
  version: number;
  sha256: string;
  installedAt: string;
}

export interface LocalState {
  packs: Record<string, InstalledPack>;
}

const freshState = (): LocalState => ({ packs: {} });
const UNSAFE_PACK_IDS = new Set(['__proto__', 'constructor', 'prototype']);
const STATE_JSON_INDENT = 2;

export class ManifestError extends Error {
  declare cause: Error;
  /** HTTP status when the server answered, undefined for a network failure. */
  status: number | undefined;

  constructor(message: string, cause?: unknown, status?: number) {
    super(message);
    this.cause = cause instanceof Error ? cause : new Error(errMessage(cause));
    this.name = 'ManifestError';
    this.status = status;
  }
}

export function getAssetsBaseUrl(): string | undefined {
  return import.meta.env.VITE_ASSETS_BASE_URL;
}

export async function getAssetsDir(): Promise<string> {
  const base = await pathAppLocalDataDir();
  return await pathJoin(base, 'assets');
}

export async function fetchRemoteManifest(baseUrl = getAssetsBaseUrl()): Promise<RemoteManifest> {
  if (!baseUrl)
    throw new ManifestError(
      'fetchRemoteManifest: VITE_ASSETS_BASE_URL is not configured'
    );
  let response: Awaited<ReturnType<typeof httpFetch>>;
  try {
    response = await httpFetch(`${baseUrl}/manifest.json`);
  } catch (catchError) {
    throw new ManifestError('fetchRemoteManifest: request failed', errMessage(catchError));
  }
  if (!response.ok)
    throw new ManifestError(
      `fetchRemoteManifest: HTTP ${response.status}`,
      undefined,
      response.status
    );
  const manifest = (await response.json()) as RemoteManifest;
  const packs = manifest.packs.filter((pack) => !UNSAFE_PACK_IDS.has(pack.id));
  if (packs.length !== manifest.packs.length) {
    try {
      await logWarn(
        'fetchRemoteManifest: dropped one or more packs with an unsafe id (__proto__/constructor/prototype)'
      );
    } catch {
      /* ignore logging failures */
    }
  }
  return { ...manifest, packs };
}

/**
 * Reads $APPLOCALDATA/assets/state.json.
 *
 * Never throws on a malformed file: state.json is rewritten after every pack
 * install, so a crash or power loss mid-write can realistically leave
 * truncated/corrupt JSON behind. Propagating the SyntaxError would brick the
 * app permanently (the error screen's "Retry" button would re-read the same
 * broken file forever). Falling back to the default state is safe instead —
 * it just replays a fresh install, and pack extraction is idempotent.
 */
export async function readLocalState(): Promise<LocalState> {
  const statePath = await pathJoin(await getAssetsDir(), 'state.json');
  if (!(await fsExists(statePath))) return freshState();
  const text = await fsReadText(statePath);
  try {
    return JSON.parse(text) as LocalState;
  } catch (catchError) {
    try {
      await logWarn(
        `readLocalState: "${statePath}" is corrupt, falling back to a fresh state: ${errMessage(catchError)}`
      );
    } catch {
      /* ignore logging failures */
    }
    return freshState();
  }
}

export async function writeLocalState(state: LocalState): Promise<void> {
  const assetsDir = await getAssetsDir();
  await fsMkdir(assetsDir, { recursive: true });
  const statePath = await pathJoin(assetsDir, 'state.json');
  await fsWriteText(statePath, JSON.stringify(state, null, STATE_JSON_INDENT));
}

export function diffPacks(remoteManifest: RemoteManifest, localState: LocalState): Pack[] {
  return remoteManifest.packs.filter((pack) => {
    const installed = localState.packs[pack.id];
    return installed?.version !== pack.version;
  });
}

export function resolvePackDescriptor(
  pack: Pack,
  platform: import('@tauri-apps/plugin-os').Platform,
): PackDescriptor {
  if (platform === 'android' && pack.android) return pack.android;
  return pack;
}
