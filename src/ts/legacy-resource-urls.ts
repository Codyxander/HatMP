import { resourceBaseUrl } from './resource-loader.ts';

/**
 * The legacy engine (src/legacy) and index.html hard-code media URLs such as "./images/room/x.png".
 * In a packaged build those resolve against the app origin (http://tauri.localhost/images/...), where
 * nothing is served: the media lives under $APPLOCALDATA/assets (desktop) or on the CDN (web).
 * Only the Vite dev/preview servers answer those paths (see serveLocalResources in vite.config.ts).
 *
 * This module rewrites "./images/", "./video/" and "./fonts/" to the real assets root, at every
 * place the engine can inject a URL, so no legacy file has to change.
 */

// Accepts a media-folder URL written relative to the page. Matches './images/a.png', rejects './assets/a.js'.
// Tester: https://regex101.com/?regex=%5C.%5C%2F%28images%7Cvideo%7Cfonts%29%5C%2F&flavor=javascript&testString=.%2Fimages%2Fa.png%0A.%2Fassets%2Fa.js
const MEDIA_URL = /\.\/(images|video|fonts)\//g;

let installed = false;

/** Redirects the page-relative media URLs of `text` to `base`. */
function rewrite(text: string, base: string): string {
  return text.replaceAll(MEDIA_URL, (_match, folder: string) => `${base}${folder}/`);
}

function patchHtmlSetter(base: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  if (!descriptor?.set || !descriptor.get) return;
  const { get, set } = descriptor;
  Object.defineProperty(Element.prototype, 'innerHTML', {
    ...descriptor,
    get,
    set(value: string) {
      set.call(this, typeof value === 'string' ? rewrite(value, base) : value);
    },
  });

  const insert = Element.prototype.insertAdjacentHTML;
  Element.prototype.insertAdjacentHTML = function (position: InsertPosition, html: string): void {
    insert.call(this, position, rewrite(html, base));
  };
}

function patchSrcAttribute(base: string): void {
  const setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name: string, value: string): void {
    const isMedia = typeof value === 'string' && (name === 'src' || name === 'poster' || name === 'style');
    setAttribute.call(this, name, isMedia ? rewrite(value, base) : value);
  };

  // `src` of <video> and <audio> is inherited: the accessor lives on HTMLMediaElement, so listing
  // HTMLVideoElement / HTMLAudioElement here would find no own descriptor and patch nothing.
  [HTMLImageElement, HTMLSourceElement, HTMLMediaElement].forEach((ctor) => {
    const descriptor = Object.getOwnPropertyDescriptor(ctor.prototype, 'src');
    if (!descriptor?.set) return;
    const { set } = descriptor;
    Object.defineProperty(ctor.prototype, 'src', {
      ...descriptor,
      set(value: string) {
        set.call(this, rewrite(String(value), base));
      },
    });
  });
}

/** Fixes the markup already in index.html, which was parsed before any patch could exist. */
function rewriteExistingMarkup(): void {
  const elements = [...document.querySelectorAll<HTMLElement>('[src^="./"], [poster^="./"]')];
  elements.forEach((el) => {
    ['src', 'poster'].forEach((name) => {
      const value = el.getAttribute(name);
      // setAttribute is patched at this point, so setting the same value again rewrites it.
      if (value?.startsWith('./')) el.setAttribute(name, value);
    });
  });
}

/**
 * Installs the URL rewriting. Call once the assets root is known to exist (after the asset sync) and
 * before the legacy engine builds any markup. Does nothing on the dev server, which serves the
 * root-relative paths itself.
 */
export async function installLegacyResourceUrls(): Promise<void> {
  if (installed || import.meta.env.DEV) return;
  const base = await resourceBaseUrl();
  patchHtmlSetter(base);
  patchSrcAttribute(base);
  rewriteExistingMarkup();
  installed = true;
}
