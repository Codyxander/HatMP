/**
 * Loads the legacy engine (src/legacy) as classic scripts.
 *
 * Those files have no import/export: they share state through top-level `var` and function
 * declarations. Imported as ES modules, those declarations would become module-local and every
 * file would lose sight of `g`, `gv`, `room1`, ... So each file is added as a real
 * `<script src>` element instead, which keeps the global-scope semantics and also satisfies the
 * `script-src 'self'` CSP (no eval, no inline code).
 */

// Bundled as plain asset URLs (not transformed, not wrapped in a module). `no-inline` matters: Vite
// turns assets under `assetsInlineLimit` into `data:` URLs, which `script-src 'self'` refuses.
const globbedFiles = import.meta.glob<string>('../legacy/**/*.js', {
  query: '?url&no-inline',
  import: 'default',
  eager: true,
});

/**
 * Load order of the original game (original-js-loaded.txt): later files rely on earlier ones.
 * `global.js` comes first there, but it is now the module src/js/global.js, imported by main.ts
 * before this runs. Loading the old src/legacy/global.js too would replace that `g` with a fresh one.
 */
export const CORE_ORDER = [
  'invoker.js',
  'gamevariables.js',
  'clothes.js',
  'clothes_zcl.js',
  'nav.js',
  'supportingChar.js',
  'sc_change.js',
  'inventory.js',
  'chat.js',
  'missyHelper.js',
  'char.js',
  'saves.js',
  'map.js',
  'enemy.js',
  'enemyEnd.js',
  'rape.js',
  'randomEvents.js',
  'trap.js',
  'rapeChar.js',
  'stats.js',
  'quickFight.js',
  'charisma.js',
  'gender.js',
  'phone.js',
  'lockpick.js',
  'revents.js',
];

/** On disk but never loaded by the original game. */
const NOT_LOADED = new Set([
  'test.js',
  'room/_example.js',
  'room/room302.js',
  'room/room455.js',
  'room/room702.js',
]);

// Accepts a room script path and captures its number: "room/room042.js" -> "042".
// Rejects anything else: "room/_example.js", "room/room42.txt", "nav.js".
// Tester: https://regex101.com/?regex=%5Eroom%5C%2Froom(%5C%5Cd%2B)%5C.js%24&testString=room%2Froom042.js%0Aroom%2F_example.js
const ROOM_FILE = /^room\/room(\d+)\.js$/;

function relativePath(globKey: string): string {
  return globKey.replace('../legacy/', '');
}

/**
 * Core scripts in their original order, then the rooms by number.
 * @param files glob result (path -> URL); a parameter so that tests do not depend on the git-ignored src/legacy
 */
export function orderedUrls(files: Record<string, string> = globbedFiles): string[] {
  const byPath = new Map(Object.entries(files).map(([key, url]) => [relativePath(key), url]));

  const core = CORE_ORDER.map((path) => {
    const url = byPath.get(path);
    if (!url) throw new Error(`Legacy script missing: ${path}`);
    return url;
  });

  const rooms = [...byPath.entries()]
    .filter(([path]) => !NOT_LOADED.has(path))
    .flatMap(([path, url]) => {
      const match = ROOM_FILE.exec(path);
      return match ? [{ n: Number(match[1]), url }] : [];
    })
    .sort((a, b) => a.n - b.n)
    .map(({ url }) => url);

  return [...core, ...rooms];
}

function loadScript(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = false;
    script.addEventListener('load', () => {
      script.remove();
      resolve();
    });
    script.addEventListener('error', () => reject(new Error(`Legacy script failed to load: ${url}`)));
    document.head.append(script);
  });
}

type ReadyHandler = (...args: unknown[]) => unknown;

interface JQueryLike {
  (target: unknown): { ready: (handler: ReadyHandler) => unknown };
  fn: { ready: (this: unknown, handler: ReadyHandler) => unknown };
}

/**
 * jQuery 3 runs `$(document).ready(...)` handlers asynchronously as soon as the DOM is ready, so a
 * handler registered by an early script (char.js builds the first room) would fire while the
 * room scripts are still loading. The original page read every `<script>` before DOMContentLoaded,
 * so handlers always saw the complete engine. This holds the handlers back to get the same
 * guarantee, and returns the function that releases them in their registration order.
 */
function holdReadyHandlers(): () => void {
  const jq = (globalThis as unknown as { jQuery: JQueryLike }).jQuery;
  const original = jq.fn.ready;
  const held: ReadyHandler[] = [];

  jq.fn.ready = function holdHandler(this: unknown, handler: ReadyHandler) {
    held.push(handler);
    return this;
  };

  return () => {
    jq.fn.ready = original;
    held.forEach((handler) => jq(document).ready(handler));
  };
}

/**
 * Runs every legacy script in the original order. All the elements are inserted at once: scripts
 * added dynamically with `async = false` are executed in insertion order, which keeps the order
 * while letting the browser download them in parallel.
 */
export async function loadLegacyScripts(files: Record<string, string> = globbedFiles): Promise<void> {
  // src/legacy/ is git-ignored, so a fresh clone (CI, E2E specs) has no engine at all. The dev server
  // still serves the shell then, which is all those specs need. Only an entirely empty folder is
  // tolerated, and only in dev: a partial engine, or a production build without it, stays an error.
  if (Object.keys(files).length === 0 && import.meta.env.DEV) {
    console.warn('No legacy script found in src/legacy: starting the shell without the game engine.');
    return;
  }

  const releaseReadyHandlers = holdReadyHandlers();
  try {
    await Promise.all(orderedUrls(files).map(loadScript));
  } finally {
    releaseReadyHandlers();
  }
}
