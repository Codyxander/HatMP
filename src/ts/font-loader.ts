// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { resourceUrl } from './resource-loader.ts';

/** @type {Promise<void> | null} */
let _loadPromise: Promise<void> | null = null;

export function loadFonts(): Promise<void> {
  _loadPromise ??= _doLoad();
  return _loadPromise;
}

async function _doLoad(): Promise<void> {
  const [woff2, woff] = await Promise.all([
    resourceUrl('fonts/digital-7.woff2'),
    resourceUrl('fonts/digital-7.woff'),
  ]);
  const style = document.createElement('style');
  style.textContent = `@font-face {
        font-family: 'digital-7';
        src: url('${woff2}') format('woff2'),
             url('${woff}') format('woff');
        font-weight: normal;
        font-style: normal;
        font-display: swap;
    }`;
  document.head.appendChild(style);
}
