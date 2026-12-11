import { isTauri } from '@tauri-apps/api/core';
import { pathAppLocalDataDir, pathJoin } from '@tauri/path';
import { tauriConvertFileSrc } from '@tauri/core';
import { getAssetsBaseUrl } from './manifestIO.ts';

let _baseDirPromise: Promise<string> | null = null;

function getAssetsBaseDir(): Promise<string> {
  _baseDirPromise ??= (async () => {
      const appDataDir = await pathAppLocalDataDir();
      return await pathJoin(appDataDir, 'assets');
    })();
  return _baseDirPromise;
}

/**
 * Resolves a path relative to the assets root (e.g. `images/general/x.png`)
 * to a URL usable as an `<img src>` or in a CSS `url()`. On native, this is a
 * local `asset://` URL under `$APPLOCALDATA/assets`; on web, a direct HTTPS
 * URL under the CDN's `/web-assets/` prefix (see `scripts/package-assets.js`). On the web dev server
 * (`yarn dev`), the path is returned as-is (`/<path>`, root-relative) instead of pointing at the CDN.
 * vite.config.ts has no plugin serving those URLs from `resources/` yet (the former
 * `legacyEnginePlugin` is gone), so they only resolve if something else serves them.
 */
export async function resourceUrl(relativePath: string): Promise<string> {
  if (!isTauri()) {
    if (import.meta.env.DEV) return `/${relativePath}`;
    const baseUrl = getAssetsBaseUrl();
    if (!baseUrl)
      throw new Error(
        'resourceUrl: VITE_ASSETS_BASE_URL is not configured'
      );
    return `${baseUrl}/web-assets/${relativePath}`;
  }
  const baseDir = await getAssetsBaseDir();
  const absolutePath = await pathJoin(baseDir, relativePath);
  return tauriConvertFileSrc(absolutePath);
}

/**
 * The URL prefix of the assets root: `${await resourceBaseUrl()}images/room/x.png` is what
 * `await resourceUrl('images/room/x.png')` returns. Lets synchronous code (the legacy engine's
 * markup) build URLs without awaiting one resolution per file.
 *
 * On native the root is one percent-encoded path (that is what `convertFileSrc` produces), so
 * the separator after it is encoded too; the asset protocol decodes the whole path.
 */
export async function resourceBaseUrl(): Promise<string> {
  if (!isTauri()) {
    if (import.meta.env.DEV) return '/';
    const baseUrl = getAssetsBaseUrl();
    if (!baseUrl)
      throw new Error(
        'resourceBaseUrl: VITE_ASSETS_BASE_URL is not configured'
      );
    return `${baseUrl}/web-assets/`;
  }
  return `${tauriConvertFileSrc(await getAssetsBaseDir())}%2F`;
}

/**
 * Resolves every `[data-resource]` element under `root` and sets its `src` accordingly.
 * Elements start without a `src` in index.html so nothing 404s before this runs.
 *
 * @param root the document, or the element whose descendants to resolve
 */
export async function hydrateResourceImages(root: ParentNode = document): Promise<void> {
  const elements = root.querySelectorAll<HTMLImageElement>('[data-resource]');
  await Promise.all(
    [...elements].map(async (el) => {
      const resource = el.dataset.resource;
      if (resource) el.setAttribute('src', await resourceUrl(resource));
    })
  );
}

/**
 * Resolves a map of `{ cssVarName: { path, suffix? } }` to `url('...')[suffix]`
 * and sets them as custom properties on `root`. `suffix` carries anything that must
 * follow the url() in the final value (e.g. `, auto` for a `cursor` fallback keyword).
 *
 * Pair with `var(--name, <fallback>)` in CSS so the property stays valid before
 * hydration runs — an unset var used bare would make the whole declaration invalid
 * at computed-value time, not just fall through to a trailing keyword.
 */
export async function hydrateResourceCssVars(
  mapping: Record<string, { path: string; suffix?: string }>,
  root: HTMLElement = document.documentElement
): Promise<void> {
  await Promise.all(
    Object.entries(mapping).map(
      async ([varName, { path, suffix = '' }]) => {
        const url = await resourceUrl(path);
        root.style.setProperty(varName, `url('${url}')${suffix}`);
      }
    )
  );
}
