// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isTauri } from '@tauri-apps/api/core';
import { appLocalDataDir, join } from '@tauri-apps/api/path';
import { convertFileSrc } from '@tauri-apps/api/core';
import { mountHtml } from '../helpers/dom.ts';

const BASE = 'https://cdn.test';

type ResourceLoader = typeof import('../../src/ts/resource-loader.ts');

/** The module caches the assets directory: load a fresh copy for each test. */
async function loadModule(): Promise<ResourceLoader> {
  vi.resetModules();
  return await import('../../src/ts/resource-loader.ts');
}

beforeEach(() => {
  vi.stubEnv('VITE_ASSETS_BASE_URL', BASE);
  // Vitest runs with DEV=true: the CDN cases below describe a production build.
  vi.stubEnv('DEV', false);
  vi.mocked(isTauri).mockReturnValue(false);
  vi.mocked(join).mockImplementation((...parts: string[]) => Promise.resolve(parts.join('/')));
  vi.mocked(appLocalDataDir).mockResolvedValue('/appdata');
  vi.mocked(convertFileSrc).mockImplementation((path: string) => `asset://localhost/${encodeURIComponent(path)}`);
});

describe('resourceUrl', () => {
  it('builds a CDN URL on the web, keeping the path as given', async () => {
    const { resourceUrl } = await loadModule();
    await expect(resourceUrl('images/general/arrowleft.png')).resolves.toBe(
      `${BASE}/web-assets/images/general/arrowleft.png`,
    );
    await expect(resourceUrl('fonts/a.woff2')).resolves.toBe(`${BASE}/web-assets/fonts/a.woff2`);
  });

  it('throws on the web when the CDN URL is not configured', async () => {
    vi.stubEnv('VITE_ASSETS_BASE_URL', '');
    const { resourceUrl } = await loadModule();
    await expect(resourceUrl('fonts/a.woff2')).rejects.toThrow('VITE_ASSETS_BASE_URL');
  });

  it('converts the local file path inside Tauri, and resolves the assets dir once', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { resourceUrl } = await loadModule();
    await expect(resourceUrl('fonts/a.woff2')).resolves.toBe(
      `asset://localhost/${encodeURIComponent('/appdata/assets/fonts/a.woff2')}`,
    );
    await resourceUrl('fonts/b.woff2');
    expect(appLocalDataDir).toHaveBeenCalledOnce();
  });
});

describe('resourceBaseUrl', () => {
  it('ends with a slash on the web', async () => {
    const { resourceBaseUrl } = await loadModule();
    await expect(resourceBaseUrl()).resolves.toBe(`${BASE}/web-assets/`);
  });

  it('throws on the web when the CDN URL is not configured', async () => {
    vi.stubEnv('VITE_ASSETS_BASE_URL', '');
    const { resourceBaseUrl } = await loadModule();
    await expect(resourceBaseUrl()).rejects.toThrow('VITE_ASSETS_BASE_URL');
  });

  it('ends with an encoded slash inside Tauri', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { resourceBaseUrl } = await loadModule();
    await expect(resourceBaseUrl()).resolves.toBe(`asset://localhost/${encodeURIComponent('/appdata/assets')}%2F`);
  });
});

describe('web dev server', () => {
  beforeEach(() => {
    vi.stubEnv('DEV', true);
  });

  it('resolves resourceUrl from the dev server root, even without a CDN URL configured', async () => {
    vi.stubEnv('VITE_ASSETS_BASE_URL', '');
    const { resourceUrl } = await loadModule();
    await expect(resourceUrl('images/general/b1.png')).resolves.toBe('/images/general/b1.png');
    await expect(resourceUrl('fonts/a.woff2')).resolves.toBe('/fonts/a.woff2');
  });

  it('keeps resourceBaseUrl consistent with resourceUrl', async () => {
    const { resourceBaseUrl, resourceUrl } = await loadModule();
    const base = await resourceBaseUrl();
    expect(base).toBe('/');
    expect(`${base}images/room/x.png`).toBe(await resourceUrl('images/room/x.png'));
  });

  it('never points to the CDN', async () => {
    const { resourceUrl } = await loadModule();
    expect(await resourceUrl('images/x.jpg')).not.toContain(BASE);
  });

  it('still reads the local assets directory inside Tauri', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    const { resourceUrl } = await loadModule();
    await expect(resourceUrl('fonts/a.woff2')).resolves.toBe(
      `asset://localhost/${encodeURIComponent('/appdata/assets/fonts/a.woff2')}`,
    );
  });

  it('hydrates data-resource images with dev server URLs', async () => {
    const { hydrateResourceImages } = await loadModule();
    mountHtml('<img id="a" data-resource="images/general/b1.png">');
    await hydrateResourceImages();
    expect(document.getElementById('a')?.getAttribute('src')).toBe('/images/general/b1.png');
  });
});

describe('hydrateResourceImages', () => {
  it('sets src from data-resource on every marked image', async () => {
    const { hydrateResourceImages } = await loadModule();
    mountHtml('<img id="a" data-resource="images/x.jpg"><img id="b" data-resource=""><img id="c">');
    await hydrateResourceImages();
    expect(document.getElementById('a')?.getAttribute('src')).toBe(`${BASE}/web-assets/images/x.jpg`);
    expect(document.getElementById('b')?.hasAttribute('src')).toBe(false);
    expect(document.getElementById('c')?.hasAttribute('src')).toBe(false);
  });
});

describe('hydrateResourceCssVars', () => {
  it('sets each custom property to a url(), with an optional suffix', async () => {
    const { hydrateResourceCssVars } = await loadModule();
    const root = document.createElement('div');
    await hydrateResourceCssVars(
      { '--bg': { path: 'images/bg.jpg' }, '--cursor': { path: 'images/c.cur', suffix: ' 4 4, auto' } },
      root,
    );
    expect(root.style.getPropertyValue('--bg')).toBe(`url('${BASE}/web-assets/images/bg.jpg')`);
    expect(root.style.getPropertyValue('--cursor')).toBe(`url('${BASE}/web-assets/images/c.cur') 4 4, auto`);
  });
});
