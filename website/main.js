// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { DOWNLOADS, PLATFORM_NAMES, REPOSITORY, detectPlatform, downloadUrl } from './site.js';

const platform = detectPlatform(navigator);
const primaryDownload = platform ? new Map(Object.entries(DOWNLOADS)).get(platform)[0] : null;
let version = null;

/** Updates the main button label and the "other platforms" title. */
function render() {
  document.querySelector('#download-title').textContent = primaryDownload
    ? 'Other platforms:'
    : 'Download:';

  if (primaryDownload) {
    document.querySelector('#primary-label').textContent =
      `Download for ${new Map(Object.entries(PLATFORM_NAMES)).get(platform)}`;
    const extension = primaryDownload.file.slice(primaryDownload.file.lastIndexOf('.'));
    document.querySelector('#primary-meta').textContent = version
      ? `Version ${version} · ${extension}`
      : extension;
  }
}

/** Shows the main button for the visitor's system, or the "not available" note. */
function setUpDownloads() {
  if (!primaryDownload) {
    document.querySelector('#unsupported').hidden = false;
    return;
  }
  const button = document.querySelector('#primary-download');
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
