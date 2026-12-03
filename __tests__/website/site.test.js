// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { describe, it, expect } from 'vitest';
import { DOWNLOADS, PLATFORM_NAMES, REPOSITORY, detectPlatform, downloadUrl } from '../../website/site.js';

describe('downloadUrl', () => {
  it('builds the "latest release" link of an asset', () => {
    expect(downloadUrl('HatMP-linux-x64.deb')).toBe(
      `https://github.com/${REPOSITORY}/releases/latest/download/HatMP-linux-x64.deb`
    );
  });
});

describe('DOWNLOADS and PLATFORM_NAMES', () => {
  it('has a display name for every platform that has downloads', () => {
    expect(Object.keys(PLATFORM_NAMES).sort()).toEqual(Object.keys(DOWNLOADS).sort());
  });

  it('declares at least one asset per platform, each with a label and a file', () => {
    for (const assets of Object.values(DOWNLOADS)) {
      expect(assets.length).toBeGreaterThan(0);
      for (const { label, file } of assets) {
        expect(label).toBeTruthy();
        expect(file).toMatch(/^HatMP-.+\.\w+$/);
      }
    }
  });
});

describe('detectPlatform', () => {
  it.each([
    ['Windows 10 user agent', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }, 'windows'],
    ['Android user agent', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' }, 'android'],
    ['Linux user agent', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }, 'linux'],
    ['Client Hints platform', { userAgentData: { platform: 'Windows' }, userAgent: '' }, 'windows'],
  ])('detects %s', (_name, nav, expected) => {
    expect(detectPlatform(nav)).toBe(expected);
  });

  it('prefers the Client Hints platform over the user agent', () => {
    expect(detectPlatform({ userAgentData: { platform: 'Android' }, userAgent: 'X11; Linux x86_64' })).toBe(
      'android'
    );
  });

  it('falls back to the user agent when the hint is empty', () => {
    expect(detectPlatform({ userAgentData: { platform: '' }, userAgent: 'Windows NT 10.0' })).toBe('windows');
  });

  it('treats Android as Android even though its user agent also says Linux', () => {
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 13)' })).toBe('android');
  });

  it.each([
    ['macOS', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' }],
    ['iOS', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' }],
    ['ChromeOS (CrOS)', { userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)' }],
    ['ChromeOS (hint)', { userAgentData: { platform: 'Chrome OS' } }],
    ['an empty navigator', {}],
  ])('returns null for %s', (_name, nav) => {
    expect(detectPlatform(nav)).toBeNull();
  });
});
