// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

/** Pure helpers of the presentation page (no DOM access, unit-tested). */

export const REPOSITORY = 'Codyxander/HatMP';

/**
 * Release asset names. They must stay the same from one release to the next:
 * the buttons use GitHub's "latest release" links, which name the file.
 */
export const DOWNLOADS = {
  windows: [{ label: 'Windows (.exe)', file: 'HatMP-windows-x64-setup.exe' }],
  android: [{ label: 'Android (.apk)', file: 'HatMP-android-arm64.apk' }],
  linux: [
    { label: 'Linux (.AppImage)', file: 'HatMP-linux-x64.AppImage' },
    { label: 'Linux (.deb)', file: 'HatMP-linux-x64.deb' },
    { label: 'Linux (.rpm)', file: 'HatMP-linux-x64.rpm' },
  ],
};

/** Display name of each platform in the main button ("Download for …"). */
export const PLATFORM_NAMES = { windows: 'Windows', android: 'Android', linux: 'Linux' };

/**
 * Link to an asset of the latest GitHub release.
 * @param {string} file
 */
export function downloadUrl(file) {
  return `https://github.com/${REPOSITORY}/releases/latest/download/${file}`;
}

/**
 * Platform of the visitor among the ones the game is built for, or null
 * (macOS, iOS, ChromeOS, unknown). Uses only low-entropy data: the
 * User-Agent Client Hints platform, else the user agent string.
 * @param {{ userAgentData?: { platform?: string }, userAgent?: string }} nav
 * @returns {'windows' | 'android' | 'linux' | null}
 */
export function detectPlatform(nav) {
  const hint = nav.userAgentData?.platform;
  const source = (hint || nav.userAgent || '').toLowerCase();

  if (source.includes('cros') || source.includes('chrome os')) return null;
  if (source.includes('android')) return 'android';
  if (source.includes('windows')) return 'windows';
  if (source.includes('linux')) return 'linux';
  return null;
}
