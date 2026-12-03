// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

const FONT_FILES = 2;
const resourceUrl = vi.hoisted(() => vi.fn<(path: string) => Promise<string>>());

vi.mock('../../src/ts/resource-loader.ts', () => ({ resourceUrl }));

async function loadModule(): Promise<typeof import('../../src/ts/font-loader.ts')> {
  vi.resetModules();
  return await import('../../src/ts/font-loader.ts');
}

beforeEach(() => {
  document.head.replaceChildren();
  resourceUrl.mockImplementation((path) => Promise.resolve(`https://cdn.test/${path}`));
});

describe('loadFonts', () => {
  it('injects an @font-face rule that points at both font files', async () => {
    const { loadFonts } = await loadModule();
    await loadFonts();
    const styles = document.head.querySelectorAll('style');
    expect(styles).toHaveLength(1);
    const css = styles[0]?.textContent ?? '';
    expect(css).toContain("font-family: 'digital-7'");
    expect(css).toContain("url('https://cdn.test/fonts/digital-7.woff2') format('woff2')");
    expect(css).toContain("url('https://cdn.test/fonts/digital-7.woff') format('woff')");
  });

  it('loads the fonts only once, however many callers there are', async () => {
    const { loadFonts } = await loadModule();
    await Promise.all([loadFonts(), loadFonts()]);
    await loadFonts();
    expect(document.head.querySelectorAll('style')).toHaveLength(1);
    expect(resourceUrl).toHaveBeenCalledTimes(FONT_FILES);
  });

  it('rejects when a font URL cannot be resolved', async () => {
    resourceUrl.mockRejectedValue(new Error('no CDN'));
    const { loadFonts } = await loadModule();
    await expect(loadFonts()).rejects.toThrow('no CDN');
    expect(document.head.querySelectorAll('style')).toHaveLength(0);
  });
});
