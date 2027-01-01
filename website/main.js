// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

import { DOWNLOADS, PLATFORM_NAMES, REPOSITORY, detectPlatform, downloadUrl } from './site.js';

const platform = detectPlatform(navigator);
const downloadMap = new Map(Object.entries(DOWNLOADS));
const primaryDownload = platform ? downloadMap.get(platform)?.[0] ?? null : null;
/** @type {string | null} */
let version = null;

/** @param {string} selector */
function getElement(selector) {
  const element = document.querySelector(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}

/** Updates the main button label and the "other platforms" title. */
function render() {
  getElement('#download-title').textContent = primaryDownload
    ? 'Other platforms:'
    : 'Download:';

  if (primaryDownload) {
    const platformName = platform
      ? new Map(Object.entries(PLATFORM_NAMES)).get(platform)
      : null;
    getElement('#primary-label').textContent =
      `Download for ${platformName ?? 'your platform'}`;
    const extension = primaryDownload.file.slice(primaryDownload.file.lastIndexOf('.'));
    getElement('#primary-meta').textContent = version
      ? `Version ${version} · ${extension}`
      : extension;
  }
}

/** Shows the main button for the visitor's system, or the "not available" note. */
function setUpDownloads() {
  if (!primaryDownload) {
    /** @type {HTMLElement} */ (getElement('#unsupported')).hidden = false;
    return;
  }
  const button = /** @type {HTMLAnchorElement} */ (getElement('#primary-download'));
  button.href = downloadUrl(primaryDownload.file);
  button.hidden = false;
  document.querySelector(`[data-file="${primaryDownload.file}"]`)?.remove();
}

setUpDownloads();
render();
if (primaryDownload) {
  try {
    const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (response.ok) {
      const { tag_name: tag } = await response.json();
      if (typeof tag === 'string') {
        version = tag.replace(/^v/, '');
        render();
      }
    }
  } catch {
    // Offline or rate-limited: the button works without the version number.
  }
}
