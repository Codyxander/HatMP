// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import {
  installLegacyAssetRewrite,
  rewriteLegacyUrl,
  rewriteLegacyUrls,
} from '../../src/ts/legacy-assets.ts';

const BASE = 'https://cdn.test/web-assets/';

describe('rewriteLegacyUrls', () => {
  it('prefixes quoted and url() asset paths in markup', () => {
    const html = ['<img src="images/a.jpg">', '<div style="background:url(images/b.jpg)"></div>', "<a href='./video/c.mp4'>"].join('');
    expect(rewriteLegacyUrls(html, BASE)).toBe(
      `<img src="${BASE}images/a.jpg"><div style="background:url(${BASE}images/b.jpg)"></div><a href='${BASE}video/c.mp4'>`,
    );
  });

  it('keeps the file extension untouched', () => {
    expect(rewriteLegacyUrls('<img src="images/general/arrowleft.png">', BASE)).toBe(
      `<img src="${BASE}images/general/arrowleft.png">`,
    );
  });

  it('leaves unrelated URLs and folders untouched', () => {
    const html = '<a href="https://example.com/images/a.jpg"><img src="icons/a.png"><p>images/ is a folder</p>';
    expect(rewriteLegacyUrls(html, BASE)).toBe(html);
  });
});

describe('rewriteLegacyUrl', () => {
  it('prefixes a bare relative asset path', () => {
    expect(rewriteLegacyUrl('images/a.jpg', BASE)).toBe(`${BASE}images/a.jpg`);
    expect(rewriteLegacyUrl('./fonts/f.woff2?v=1', BASE)).toBe(`${BASE}fonts/f.woff2?v=1`);
  });

  it('ignores absolute URLs, data URIs and paths without an extension', () => {
    expect(rewriteLegacyUrl('https://x.test/images/a.jpg', BASE)).toBe('https://x.test/images/a.jpg');
    expect(rewriteLegacyUrl('data:image/png;base64,AAAA', BASE)).toBe('data:image/png;base64,AAAA');
    expect(rewriteLegacyUrl('images/folder', BASE)).toBe('images/folder');
  });
});

function fakeJQuery(): {
  htmlPrefilter: ReturnType<typeof vi.fn<(html: string) => string>>;
  attrHooks: Record<string, { set?: (elem: Element, value: unknown, name: string) => unknown } | undefined>;
} {
  return { htmlPrefilter: vi.fn((html: string) => html), attrHooks: {} };
}

describe('installLegacyAssetRewrite', () => {
  it('does nothing when disabled', async () => {
    const jQuery = fakeJQuery();
    const original = jQuery.htmlPrefilter;
    await expect(installLegacyAssetRewrite({ jQuery, enabled: false, baseUrl: BASE })).resolves.toBeNull();
    expect(jQuery.htmlPrefilter).toBe(original);
  });

  it('throws when enabled without jQuery', async () => {
    vi.stubGlobal('jQuery', undefined);
    await expect(installLegacyAssetRewrite({ enabled: true, baseUrl: BASE })).rejects.toThrow('jQuery');
  });

  it('rewrites HTML through the prefilter, after the previous prefilter ran', async () => {
    const jQuery = fakeJQuery();
    const previous = jQuery.htmlPrefilter;
    previous.mockReturnValue('<img src="images/a.jpg">');
    await installLegacyAssetRewrite({ jQuery, enabled: true, baseUrl: BASE });
    expect(jQuery.htmlPrefilter('ignored')).toBe(`<img src="${BASE}images/a.jpg">`);
    expect(previous).toHaveBeenCalledWith('ignored');
  });

  it('rewrites string src attributes and delegates the other values', async () => {
    const jQuery = fakeJQuery();
    const previousSet = vi.fn().mockReturnValue('previous');
    jQuery.attrHooks['src'] = { set: previousSet };
    await installLegacyAssetRewrite({ jQuery, enabled: true, baseUrl: BASE });

    const img = document.createElementNS('http://www.w3.org/1999/xhtml', 'img');
    const set = jQuery.attrHooks['src']?.set;
    expect(set?.(img, 'images/a.jpg', 'src')).toBe('images/a.jpg');
    expect(img.getAttribute('src')).toBe(`${BASE}images/a.jpg`);
    expect(set?.(img, null, 'src')).toBe('previous');
    expect(previousSet).toHaveBeenCalledWith(img, null, 'src');
  });

  it('restores the original hooks when the returned function is called', async () => {
    const jQuery = fakeJQuery();
    const original = jQuery.htmlPrefilter;
    const restore = await installLegacyAssetRewrite({ jQuery, enabled: true, baseUrl: BASE });
    expect(jQuery.htmlPrefilter).not.toBe(original);
    restore?.();
    expect(jQuery.htmlPrefilter).toBe(original);
    expect('src' in jQuery.attrHooks).toBe(false);
  });

  it('puts back a previously registered src hook on restore', async () => {
    const jQuery = fakeJQuery();
    const previousHook = { set: vi.fn() };
    jQuery.attrHooks['src'] = previousHook;
    const restore = await installLegacyAssetRewrite({ jQuery, enabled: true, baseUrl: BASE });
    restore?.();
    expect(jQuery.attrHooks['src']).toBe(previousHook);
  });
});
