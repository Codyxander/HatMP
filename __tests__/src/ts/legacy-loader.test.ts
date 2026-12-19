// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CORE_ORDER, loadLegacyScripts, orderedUrls } from '../../../src/ts/legacy-loader.ts';

/**
 * src/legacy/ is git-ignored (CI has none of it), so these tests never rely on the real folder:
 * they feed the loader a fake glob result (relative path under ../legacy/ -> URL).
 */

const key = (path: string) => `../legacy/${path}`;

/** A glob result holding every core script, plus `extra` paths. URLs are `/u/<path>`. */
function fakeGlob(extra: string[] = [], without: string[] = []): Record<string, string> {
  return Object.fromEntries(
    [...CORE_ORDER, ...extra]
      .filter((path) => !without.includes(path))
      .map((path) => [key(path), `/u/${path}`]),
  );
}

describe('orderedUrls', () => {
  it('puts the core scripts first, in the original order', () => {
    const urls = orderedUrls(fakeGlob());
    expect(urls).toEqual(CORE_ORDER.map((path) => `/u/${path}`));
  });

  it('appends the rooms sorted by number, not alphabetically', () => {
    const urls = orderedUrls(fakeGlob(['room/room100.js', 'room/room9.js', 'room/room042.js']));
    expect(urls.slice(CORE_ORDER.length)).toEqual(['/u/room/room9.js', '/u/room/room042.js', '/u/room/room100.js']);
  });

  it('skips the files the original game never loaded', () => {
    const urls = orderedUrls(fakeGlob(['test.js', 'room/_example.js', 'room/room302.js', 'room/room455.js', 'room/room702.js']));
    expect(urls).toHaveLength(CORE_ORDER.length);
  });

  it('ignores files that are neither core scripts nor room scripts', () => {
    const urls = orderedUrls(fakeGlob(['global.js', 'room/room12.txt', 'other/room5.js']));
    expect(urls).toHaveLength(CORE_ORDER.length);
  });

  it('throws when a core script is missing', () => {
    expect(() => orderedUrls(fakeGlob([], ['invoker.js']))).toThrow('Legacy script missing: invoker.js');
  });
});

describe('loadLegacyScripts', () => {
  type ReadyHandler = (...args: unknown[]) => unknown;
  const ready = vi.fn();
  const originalReady = vi.fn();
  /** The `<script>` elements appended to <head>, in insertion order. */
  let appended: HTMLScriptElement[] = [];

  /** Fires `load` on every pending script, which lets loadLegacyScripts() resolve. */
  const finishLoading = () => appended.forEach((script) => script.dispatchEvent(new Event('load')));

  beforeEach(() => {
    appended = [];
    vi.spyOn(document.head, 'append').mockImplementation((...nodes: (Node | string)[]) => {
      appended.push(...nodes.filter((node): node is HTMLScriptElement => node instanceof HTMLScriptElement));
    });
    const jq = Object.assign(vi.fn(() => ({ ready })), { fn: { ready: originalReady } });
    vi.stubGlobal('jQuery', jq);
    vi.stubEnv('DEV', false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('inserts one ordered, non-async script per file', async () => {
    const pending = loadLegacyScripts(fakeGlob(['room/room2.js']));
    expect(appended.map((script) => script.getAttribute('src'))).toEqual([...CORE_ORDER, 'room/room2.js'].map((path) => `/u/${path}`));
    expect(appended.every((script) => script.async === false)).toBe(true);
    finishLoading();
    await expect(pending).resolves.toBeUndefined();
  });

  it('removes each script element once it has loaded', async () => {
    const remove = vi.spyOn(HTMLScriptElement.prototype, 'remove');
    const pending = loadLegacyScripts(fakeGlob());
    finishLoading();
    await pending;
    expect(remove).toHaveBeenCalledTimes(CORE_ORDER.length);
  });

  it('rejects when a script fails to load, and still releases the held handlers', async () => {
    const jq = (globalThis as unknown as { jQuery: { fn: { ready: ReadyHandler } } }).jQuery;
    const pending = loadLegacyScripts(fakeGlob());
    const [first] = appended;
    first?.dispatchEvent(new Event('error'));
    await expect(pending).rejects.toThrow('Legacy script failed to load: /u/invoker.js');
    expect(jq.fn.ready).toBe(originalReady);
  });

  it('holds the jQuery ready handlers while loading, then replays them in order', async () => {
    const jq = (globalThis as unknown as { jQuery: { fn: { ready: ReadyHandler } } }).jQuery;
    const pending = loadLegacyScripts(fakeGlob());
    const first = vi.fn();
    const second = vi.fn();

    jq.fn.ready(first);
    jq.fn.ready(second);
    expect(ready).not.toHaveBeenCalled();
    expect(originalReady).not.toHaveBeenCalled();

    finishLoading();
    await pending;

    expect(jq.fn.ready).toBe(originalReady);
    expect(ready.mock.calls.map(([handler]) => handler)).toEqual([first, second]);
  });

  it('throws on an empty folder in production and restores jQuery', async () => {
    const jq = (globalThis as unknown as { jQuery: { fn: { ready: ReadyHandler } } }).jQuery;
    await expect(loadLegacyScripts({})).rejects.toThrow('Legacy script missing: invoker.js');
    expect(jq.fn.ready).toBe(originalReady);
    expect(appended).toHaveLength(0);
  });

  it('starts the shell with a warning on an empty folder in dev', async () => {
    vi.stubEnv('DEV', true);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(loadLegacyScripts({})).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('No legacy script found'));
    expect(appended).toHaveLength(0);
  });

  it('still throws on a partial engine in dev', async () => {
    vi.stubEnv('DEV', true);
    await expect(loadLegacyScripts(fakeGlob([], ['invoker.js']))).rejects.toThrow('Legacy script missing: invoker.js');
  });
});
