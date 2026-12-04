// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// The app CSP is `script-src 'self'`: the browser refuses every inline event handler attribute
// (`onclick="..."`, `onerror="..."`). The dev server in a plain browser has no CSP, so the legacy
// engine's own inline handlers only fail in the packaged app, where the buttons silently do nothing.
//
// Rather than editing the legacy scripts (served untouched, see scripts/legacyEnginePlugin.js) or
// weakening the CSP with 'unsafe-inline', the two shapes the engine actually emits are recognised
// and turned into inert data attributes, which two delegated listeners then act on:
//   - `onclick="invoker.invoke(3, 'btnclick', 0)"`  (room/room003.js)  -> data-legacy-invoke
//   - `onerror="this.onerror=null;this.src='URL';"` (nav.js buildBgTag) -> data-legacy-fallback
// Any other handler is left as it is: it stays blocked, which is visible in the console, instead of
// being guessed at (nothing here ever evaluates a string as code).

const INVOKE_ATTRIBUTE = 'data-legacy-invoke';
const FALLBACK_ATTRIBUTE = 'data-legacy-fallback';

const ONCLICK_PREFIX = ' onclick="invoker.invoke(';
const ONCLICK_SUFFIX = ')"';
const ONERROR_PREFIX = ' onerror="this.onerror=null;this.src=\'';
const ONERROR_SUFFIX = '\';"';

/** Characters that would let a captured value escape the attribute it is written back into. */
const UNSAFE_URL_CHARACTERS = ['"', '\'', '<', '>', '\\'];

/** An opening and a closing quote: the shortest quoted literal is the empty string `''`. */
const MIN_QUOTED_LENGTH = 2;

type ArgumentValue = number | string;

/** The part of jQuery this module hooks: the filter it applies to every HTML string. */
interface JQueryPrefilter {
  htmlPrefilter: (html: string) => string;
}

interface InstallLegacyInlineHandlersOptions {
  jQuery?: JQueryPrefilter | undefined;
}

/**
 * Parses one literal argument: a number (`0`, `-1`) or a quoted word (`'btnclick'`).
 * Anything else (a call, a variable, an operator) is not accepted, so nothing is ever evaluated.
 */
function parseLiteral(token: string): ArgumentValue | null {
  const text = token.trim();
  if (text === '') return null;
  const quote = '\'';
  if (text.length >= MIN_QUOTED_LENGTH && text.startsWith(quote) && text.endsWith(quote)) {
    const inner = text.slice(1, -1);
    return UNSAFE_URL_CHARACTERS.some((char) => inner.includes(char)) ? null : inner;
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** Parses a comma separated list of literals, or null when any item is not a plain literal. */
function parseArguments(list: string): ArgumentValue[] | null {
  const parsed = list.split(',').map(parseLiteral);
  return parsed.every((value) => value !== null) ? parsed : null;
}

/**
 * Replaces every `prefix ... suffix` span of `html` by `build(inner)`; a span for which `build`
 * returns null is kept as it was.
 */
function replaceSpans(
  html: string,
  prefix: string,
  suffix: string,
  build: (inner: string) => string | null,
): string {
  const start = html.indexOf(prefix);
  if (start < 0) return html;
  const innerStart = start + prefix.length;
  const end = html.indexOf(suffix, innerStart);
  const replacement = end < 0 ? null : build(html.slice(innerStart, end));
  // Recursion depth is the number of handlers in one HTML string: a handful at most.
  if (replacement === null || end < 0) {
    return html.slice(0, innerStart) + replaceSpans(html.slice(innerStart), prefix, suffix, build);
  }
  return html.slice(0, start) + replacement + replaceSpans(html.slice(end + suffix.length), prefix, suffix, build);
}

/**
 * Rewrites the legacy engine's inline `onclick`/`onerror` attributes (the two shapes it emits) to
 * inert `data-legacy-*` attributes. Markup without them, or with any other handler, is returned as is.
 */
export function neutralizeInlineHandlers(html: string): string {
  const withClicks = replaceSpans(html, ONCLICK_PREFIX, ONCLICK_SUFFIX, (list) => {
    const args = parseArguments(list);
    if (!args) return null;
    const normalised = args.map((arg) => (typeof arg === 'string' ? `'${arg}'` : String(arg))).join(',');
    return ` ${INVOKE_ATTRIBUTE}="${normalised}"`;
  });
  return replaceSpans(withClicks, ONERROR_PREFIX, ONERROR_SUFFIX, (url) =>
    UNSAFE_URL_CHARACTERS.some((char) => url.includes(char)) ? null : ` ${FALLBACK_ATTRIBUTE}="${url}"`,
  );
}

/** Delegated replacement of `onclick="invoker.invoke(...)"`. */
function onDocumentClick(event: Event): void {
  if (!(event.target instanceof Element)) return;
  const source = event.target.closest(`[${INVOKE_ATTRIBUTE}]`);
  const args = parseArguments(source?.getAttribute(INVOKE_ATTRIBUTE) ?? '');
  const invoker: unknown = Reflect.get(globalThis, 'invoker');
  if (!args || typeof invoker !== 'object' || invoker === null) return;
  const invoke: unknown = Reflect.get(invoker, 'invoke');
  if (typeof invoke === 'function') Reflect.apply(invoke, invoker, args);
}

/**
 * Delegated replacement of `onerror="this.onerror=null;this.src='...'"`. `error` does not bubble,
 * hence the capture phase. The attribute is removed first: the fallback is tried only once.
 */
function onDocumentError(event: Event): void {
  const image = event.target;
  if (!(image instanceof HTMLImageElement)) return;
  const fallback = image.getAttribute(FALLBACK_ATTRIBUTE);
  if (fallback === null) return;
  image.removeAttribute(FALLBACK_ATTRIBUTE);
  image.setAttribute('src', fallback);
}

/**
 * Hooks jQuery's `htmlPrefilter` and the document so the legacy engine's inline handlers keep
 * working under a CSP that forbids them. Must run before the engine's scripts; call it after
 * `installLegacyAssetRewrite`, so the fallback URL it captures has already been rewritten.
 *
 * @returns A function that removes the hooks.
 */
export function installLegacyInlineHandlers({
  jQuery: injectedJQuery = (globalThis as unknown as { jQuery?: JQueryPrefilter }).jQuery,
}: InstallLegacyInlineHandlersOptions = {}): () => void {
  if (!injectedJQuery) throw new Error('installLegacyInlineHandlers: jQuery must be on window');
  const target: JQueryPrefilter = injectedJQuery;
  const previousPrefilter = target.htmlPrefilter;
  Object.assign(target, {
    htmlPrefilter: (html: string) => neutralizeInlineHandlers(previousPrefilter(html)),
  });
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('error', onDocumentError, true);

  return () => {
    Object.assign(target, { htmlPrefilter: previousPrefilter });
    document.removeEventListener('click', onDocumentClick);
    document.removeEventListener('error', onDocumentError, true);
  };
}
