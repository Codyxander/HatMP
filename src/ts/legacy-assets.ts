// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { resourceBaseUrl } from './resource-loader.ts';

// The legacy engine (src/js/migrator/) builds relative asset URLs at run time:
// `'<img src="./images/room/' + file + '">'`, `url(./images/...)`, `images/speaker/me.png`.
// Only the dev server resolves them. Everywhere else the assets live elsewhere: on the CDN
// (web) or in $APPLOCALDATA/assets (native). Rather than touching ~25 legacy files, the
// engine's two entry points for URLs are hooked once, when jQuery is on window:
//   - jQuery.htmlPrefilter, which jQuery calls on every HTML string before parsing it
//     (.html(), .append(), $('<img ...>')), covers almost everything;
//   - the `src` attribute hook covers .attr('src', url).

// A quote or "(" opens the URL; then an optional "./", then a media folder; the lookahead
// requires a file extension before the closing quote, so `type="video/mp4"` is left alone.
// No lookbehind: it would be a SyntaxError on older WebViews.
// Matches: `"./images/room/a.png"` and `url(./images/bg.jpg)`; rejects: `type="video/mp4"` (no extension).
// Tester: https://regex101.com/?regex=%28%5B%22%27%28%5D%29%28%3F%3A%5C.%5C%2F%29%3F%28%28%3F%3Aimages%7Cvideo%7Cfonts%29%5C%2F%28%3F%3D%5B%5E%22%27%5D%2A%5C.%5BA-Za-z0-9%5D%7B2%2C5%7D%5B%22%27%3F%23%29%5D%29%29&flags=g&flavor=javascript&testString=%3Cimg%20src%3D%22.%2Fimages%2Froom%2Fa.png%22%3E%0Aurl%28.%2Fimages%2Fbg.jpg%29%0A%3Csource%20type%3D%22video%2Fmp4%22%3E
const LEGACY_URL = /(["'(])(?:\.\/)?((?:images|video|fonts)\/[^"']*?\.[A-Za-z0-9]{2,5})(?=["'?#)])/g;

/**
 * Points every relative media URL of `text` (HTML, a CSS value or a bare URL) at `baseUrl`.
 * Idempotent: an URL that is already absolute is not matched again.
 *
 * @param {string} text
 * @param {string} baseUrl ends with a separator, e.g. `https://cdn/web-assets/`
 * @returns {string}
 */
export function rewriteLegacyUrls(text: string, baseUrl: string): string {
  return text.replace(LEGACY_URL, (_match: string, opening: string, path: string) =>
    `${opening}${baseUrl}${path}`
  );
}

// The same, for a value that is the URL itself (`.attr('src', './images/a.png')`): no quote before it.
// The input is the engine's own value (never user input) and the scan is anchored at the start.
// Matches: `./images/a.png` and `video/clip.mp4?x=1`; rejects: `https://cdn/images/a.png` (already absolute).
// Tester: https://regex101.com/?regex=%5E%28%3F%3A%5C.%5C%2F%29%3F%28%28%3F%3Aimages%7Cvideo%7Cfonts%29%5C%2F%28%3F%3D%5B%5E%22%27%5D%2A%5C.%5BA-Za-z0-9%5D%7B2%2C5%7D%28%3F%3A%5B%3F%23%5D.%2A%29%3F%24%29%29&flags=gm&flavor=javascript&testString=.%2Fimages%2Fa.png%0Avideo%2Fclip.mp4%3Fx%3D1%0Ahttps%3A%2F%2Fcdn%2Fimages%2Fa.png
const LEGACY_BARE_URL = /^(?:\.\/)?((?:images|video|fonts)\/[^"']*?\.[A-Za-z0-9]{2,5})(?=[?#]|$)/;

/**
 * Same as {@link rewriteLegacyUrls}, for a string that is one URL and nothing else.
 *
 * @param {string} url
 * @param {string} baseUrl ends with a separator
 * @returns {string}
 */
export function rewriteLegacyUrl(url: string, baseUrl: string): string {
  return url.replace(LEGACY_BARE_URL, (_match: string, path: string) =>
    `${baseUrl}${path}`
  );
}

/**
 * Minimal portion of jQuery used by this module.
 */
interface JQueryHooks {
  htmlPrefilter: (html: string) => string;
  attrHooks: Record<string, {
    set?: (elem: Element, value: unknown, name: string) => unknown;
  } | undefined>;
}

interface InstallLegacyAssetRewriteOptions {
  jQuery?: JQueryHooks;
  enabled?: boolean;
  baseUrl?: string;
}

/**
 * Installs the hooks on jQuery. Must run before the engine's scripts.
 *
 * Skipped during development (`enabled` defaults to false there): the dev server serves
 * `resources/` itself, which is what the audit and a phone on the LAN rely on.
 *
 * @param options Configuration for installing the compatibility hooks.
 * @returns A function that removes the hooks, or null when nothing was installed.
 */
export async function installLegacyAssetRewrite({
  jQuery: injectedJQuery = (globalThis as unknown as { jQuery?: JQueryHooks }).jQuery,
  enabled = !import.meta.env.DEV,
  baseUrl,
}: InstallLegacyAssetRewriteOptions = {}): Promise<(() => void) | null> {
  if (!enabled) return null;
  if (!injectedJQuery) throw new Error('installLegacyAssetRewrite: jQuery must be on window');
  // Patching the library object is the whole purpose of this function, hence Object.assign
  // on a local alias rather than property assignments on the parameter.
  const target: JQueryHooks = injectedJQuery;
  const base = baseUrl ?? (await resourceBaseUrl());

  const previousPrefilter = target.htmlPrefilter;
  Object.assign(target, {
    htmlPrefilter: (html: string) => rewriteLegacyUrls(previousPrefilter(html), base),
  });

  const previousSrcHook = target.attrHooks['src'];
  Object.assign(target.attrHooks, {
    src: {
      ...previousSrcHook,
      set(elem: Element, value: unknown, name: string): unknown {
        if (typeof value !== 'string') return previousSrcHook?.set?.(elem, value, name);
        elem.setAttribute('src', rewriteLegacyUrl(value, base));
        return value;
      },
    },
  });

  return () => {
    Object.assign(target, { htmlPrefilter: previousPrefilter });
    if (previousSrcHook) Object.assign(target.attrHooks, { src: previousSrcHook });
    else Reflect.deleteProperty(target.attrHooks, 'src');
  };
}
