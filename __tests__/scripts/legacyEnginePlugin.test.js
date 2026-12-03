// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Writable } from 'node:stream';
import { legacyEnginePlugin } from '../../scripts/legacyEnginePlugin.js';

const VIRTUAL_ID = 'virtual:legacy-engine';
const RESOLVED_ID = `\0${VIRTUAL_ID}`;

/** @type {string} */
let root;

/**
 * @param {string} relative path under the temporary repository
 * @param {string | Buffer} content
 */
function write(relative, content) {
  const file = join(root, relative);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

/** Plugin with its hooks typed loosely: the tests call them with hand-made contexts. */
function createPlugin(base = '/') {
  const plugin = /** @type {any} */ (legacyEnginePlugin({ root }));
  plugin.configResolved({ base });
  return plugin;
}

/**
 * Minimal ServerResponse: a Writable that records status, headers and body, and resolves
 * `finished` once the response ends (by `end()` or when a piped stream completes).
 */
function createResponse() {
  /** @type {Buffer[]} */
  const chunks = [];
  const res = /** @type {any} */ (
    new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.from(chunk));
        callback();
      },
    })
  );
  res.statusCode = 200;
  /** @type {Record<string, unknown>} */
  res.headers = {};
  res.setHeader = (/** @type {string} */ name, /** @type {unknown} */ value) => {
    res.headers[name] = value;
  };
  res.finished = new Promise((resolve) => res.on('finish', resolve));
  res.body = () => Buffer.concat(chunks).toString('utf8');
  return res;
}

/**
 * Starts the dev server hooks and returns the middleware and the watcher plumbing.
 * @param {any} plugin
 */
function startServer(plugin) {
  /** @type {Array<(file: string) => void>} */
  const changeListeners = [];
  const send = vi.fn();
  /** @type {(req: any, res: any, next: () => void) => Promise<unknown>} */
  let middleware = async () => undefined;
  plugin.configureServer({
    watcher: { on: (/** @type {string} */ _event, /** @type {(file: string) => void} */ cb) => changeListeners.push(cb) },
    ws: { send },
    middlewares: { use: (/** @type {typeof middleware} */ fn) => (middleware = fn) },
  });
  return { middleware, send, change: (/** @type {string} */ file) => changeListeners.forEach((cb) => cb(file)) };
}

/**
 * Runs the middleware for a request and reports whether it fell through to `next()`.
 * @param {ReturnType<typeof startServer>} server
 * @param {{ url?: string, method?: string, headers?: Record<string, string> }} request
 */
async function request(server, { url = '/', method = 'GET', headers = {} } = {}) {
  const res = createResponse();
  const next = vi.fn();
  await server.middleware({ url, method, headers }, res, next);
  if (!next.mock.calls.length) await res.finished;
  return { res, next };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'hatmp-legacy-'));
  write('original-js-loaded.txt', 'global.js\r\nutils.js\n# a comment\nnotes.txt\n\n  lib/extra.js  \nutils.js\n');
  write('src/js/legacy/global.js', 'var g = {};\n');
  write('src/js/legacy/utils.js', '0123456789');
  write('src/js/legacy/lib/extra.js', 'var extra = 1;\n');
  write('resources/images/room/a.png', 'PNGDATA');
  write('resources/video/clip.mp4', '0123456789');
  write('images/root-only.png', 'ROOT');
  write('resources/images/room/data.xyz', 'unknown type');
  write('src/js/secret.js', 'secret');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('plugin identity and virtual module', () => {
  it('is named after the legacy engine', () => {
    expect(createPlugin().name).toBe('hatmp-legacy-engine');
  });

  it('resolves only the virtual module id', () => {
    const plugin = createPlugin();
    expect(plugin.resolveId(VIRTUAL_ID)).toBe(RESOLVED_ID);
    expect(plugin.resolveId('./other')).toBeNull();
  });

  it('does not load anything but the resolved virtual module', async () => {
    expect(await createPlugin().load('./other')).toBeNull();
  });

  it('exports the scripts in load order, deduplicated by Set only for the candidates, with the base prefix', async () => {
    const addWatchFile = vi.fn();
    const code = await createPlugin('/app/').load.call({ addWatchFile }, RESOLVED_ID);

    expect(addWatchFile).toHaveBeenCalledWith(join(root, 'original-js-loaded.txt'));
    const urls = JSON.parse(/** @type {string} */ (code).match(/LEGACY_SCRIPTS = (.*);/)?.[1] ?? '[]');
    // Comments and non-.js lines are ignored; surrounding spaces and CRLF are trimmed.
    expect(urls).toEqual([
      '/app/legacy/global.js',
      '/app/legacy/utils.js',
      '/app/legacy/lib/extra.js',
      '/app/legacy/utils.js',
    ]);
  });

  it('adds a trailing slash to a base that has none', async () => {
    const code = await createPlugin('/app').load.call({ addWatchFile: vi.fn() }, RESOLVED_ID);
    expect(code).toContain('/app/legacy/utils.js');
  });

  it('skips global.js once it has been migrated to an ES module', async () => {
    write('src/js/legacy/global.js', 'export const g = {};\n');
    const code = await createPlugin().load.call({ addWatchFile: vi.fn() }, RESOLVED_ID);

    expect(code).not.toContain('global.js');
    expect(code).toContain('utils.js');
  });

  it('keeps global.js when it is still a classic script that merely mentions "import" in text', async () => {
    write('src/js/legacy/global.js', 'var s = "import me"; // export nothing\n');
    const code = await createPlugin().load.call({ addWatchFile: vi.fn() }, RESOLVED_ID);

    expect(code).toContain('global.js');
  });

  it('keeps global.js in the list when the file is missing (reported later as a missing script)', async () => {
    rmSync(join(root, 'src/js/legacy/global.js'));
    const code = await createPlugin().load.call({ addWatchFile: vi.fn() }, RESOLVED_ID);

    expect(code).toContain('global.js');
  });

  it('rejects when original-js-loaded.txt is missing', async () => {
    rmSync(join(root, 'original-js-loaded.txt'));
    await expect(createPlugin().load.call({ addWatchFile: vi.fn() }, RESOLVED_ID)).rejects.toThrow();
  });

  it('re-reads the list after buildStart resets the cache', async () => {
    const plugin = createPlugin();
    const context = { addWatchFile: vi.fn() };
    expect(await plugin.load.call(context, RESOLVED_ID)).not.toContain('late.js');

    write('original-js-loaded.txt', 'late.js\n');
    expect(await plugin.load.call(context, RESOLVED_ID)).not.toContain('late.js');

    plugin.buildStart();
    expect(await plugin.load.call(context, RESOLVED_ID)).toContain('late.js');
  });
});

describe('generateBundle', () => {
  it('emits every script as an asset under legacy/', async () => {
    const emitFile = vi.fn();
    await createPlugin().generateBundle.call({ emitFile });

    const names = emitFile.mock.calls.map(([asset]) => asset.fileName);
    expect(names).toEqual(['legacy/global.js', 'legacy/utils.js', 'legacy/lib/extra.js', 'legacy/utils.js']);
    expect(emitFile.mock.calls[1]?.[0]).toMatchObject({ type: 'asset' });
    expect(emitFile.mock.calls[1]?.[0].source.toString()).toBe('0123456789');
  });

  it('fails the build when a listed script does not exist', async () => {
    rmSync(join(root, 'src/js/legacy/utils.js'));
    await expect(createPlugin().generateBundle.call({ emitFile: vi.fn() })).rejects.toThrow();
  });
});

describe('dev server: file watching', () => {
  it('asks the page to fully reload when an engine script changes', () => {
    const server = startServer(createPlugin());
    server.change(join(root, 'src', 'js', 'legacy', 'utils.js'));

    expect(server.send).toHaveBeenCalledWith({ type: 'full-reload' });
  });

  it('ignores changes outside the engine folder', () => {
    const server = startServer(createPlugin());
    server.change(join(root, 'src', 'js', 'other.js'));

    expect(server.send).not.toHaveBeenCalled();
  });

  it('re-reads the load order when original-js-loaded.txt changes', async () => {
    const plugin = createPlugin();
    const server = startServer(plugin);
    const context = { addWatchFile: vi.fn() };
    await plugin.load.call(context, RESOLVED_ID);

    write('original-js-loaded.txt', 'fresh.js\n');
    server.change(join(root, 'original-js-loaded.txt'));

    expect(await plugin.load.call(context, RESOLVED_ID)).toContain('fresh.js');
  });
});

describe('dev server: engine scripts', () => {
  it('serves a listed script as JavaScript', async () => {
    const { res, next } = await request(startServer(createPlugin()), { url: '/legacy/utils.js' });

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(res.headers['Content-Type']).toBe('text/javascript; charset=utf-8');
    expect(res.headers['Cache-Control']).toBe('no-cache');
    expect(res.headers['Accept-Ranges']).toBe('bytes');
    expect(res.headers['Content-Length']).toBe(10);
    expect(res.body()).toBe('0123456789');
  });

  it('ignores the query string and honours the base', async () => {
    const { res } = await request(startServer(createPlugin('/app/')), { url: '/app/legacy/utils.js?v=3#x' });

    expect(res.body()).toBe('0123456789');
  });

  it('serves a script located in a sub-folder', async () => {
    const { res } = await request(startServer(createPlugin()), { url: '/legacy/lib/extra.js' });

    expect(res.body()).toBe('var extra = 1;\n');
  });

  it('falls through for a script that is not in the load order', async () => {
    write('src/js/legacy/unlisted.js', 'x');
    const { next } = await request(startServer(createPlugin()), { url: '/legacy/unlisted.js' });

    expect(next).toHaveBeenCalledOnce();
  });

  it('falls through for a path traversal attempt', async () => {
    const { next } = await request(startServer(createPlugin()), { url: '/legacy/../secret.js' });

    expect(next).toHaveBeenCalledOnce();
  });

  it('answers 404 for a listed script that is missing from the disk', async () => {
    rmSync(join(root, 'src/js/legacy/utils.js'));
    const { res } = await request(startServer(createPlugin()), { url: '/legacy/utils.js' });

    expect(res.statusCode).toBe(404);
  });

  it('falls through for a malformed URL encoding', async () => {
    const { next } = await request(startServer(createPlugin()), { url: '/legacy/%E0%A4%A' });

    expect(next).toHaveBeenCalledOnce();
  });

  it.each(['POST', 'PUT', 'DELETE'])('falls through for a %s request', async (method) => {
    const { next } = await request(startServer(createPlugin()), { url: '/legacy/utils.js', method });

    expect(next).toHaveBeenCalledOnce();
  });

  it('falls through for unrelated URLs', async () => {
    const server = startServer(createPlugin());

    expect((await request(server, { url: '/index.html' })).next).toHaveBeenCalledOnce();
    expect((await request(server, { url: undefined })).next).toHaveBeenCalledOnce();
  });
});

describe('dev server: Range and HEAD', () => {
  const get = (/** @type {string} */ range) =>
    request(startServer(createPlugin()), { url: '/legacy/utils.js', headers: { range } });

  it('answers a bounded range with 206', async () => {
    const { res } = await get('bytes=2-5');

    expect(res.statusCode).toBe(206);
    expect(res.headers['Content-Range']).toBe('bytes 2-5/10');
    expect(res.headers['Content-Length']).toBe(4);
    expect(res.body()).toBe('2345');
  });

  it('answers an open-ended range up to the end of the file', async () => {
    const { res } = await get('bytes=7-');

    expect(res.statusCode).toBe(206);
    expect(res.body()).toBe('789');
  });

  it('clamps the end of a range to the file size', async () => {
    const { res } = await get('bytes=8-999');

    expect(res.headers['Content-Range']).toBe('bytes 8-9/10');
    expect(res.body()).toBe('89');
  });

  it('answers a suffix range with the last bytes', async () => {
    const { res } = await get('bytes=-3');

    expect(res.statusCode).toBe(206);
    expect(res.body()).toBe('789');
  });

  it('serves the whole file when a suffix range is longer than the file', async () => {
    const { res } = await get('bytes=-99');

    expect(res.headers['Content-Range']).toBe('bytes 0-9/10');
    expect(res.body()).toBe('0123456789');
  });

  it.each(['bytes=50-60', 'bytes=5-2'])('answers 416 for the unsatisfiable range %s', async (range) => {
    const { res } = await get(range);

    expect(res.statusCode).toBe(416);
    expect(res.headers['Content-Range']).toBe('bytes */10');
  });

  it.each(['bytes=-', 'items=1-2', 'bytes=1-2,4-5'])('ignores the malformed range "%s"', async (range) => {
    const { res } = await get(range);

    expect(res.statusCode).toBe(200);
    expect(res.body()).toBe('0123456789');
  });

  it('answers HEAD with the headers and no body', async () => {
    const { res } = await request(startServer(createPlugin()), { url: '/legacy/utils.js', method: 'HEAD' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['Content-Length']).toBe(10);
    expect(res.body()).toBe('');
  });
});

describe('dev server: media files', () => {
  it('serves an image from resources/ with its MIME type', async () => {
    const { res } = await request(startServer(createPlugin()), { url: '/images/room/a.png' });

    expect(res.headers['Content-Type']).toBe('image/png');
    expect(res.body()).toBe('PNGDATA');
  });

  it('falls back to the repository root when the file is not in resources/', async () => {
    const { res } = await request(startServer(createPlugin()), { url: '/images/root-only.png' });

    expect(res.body()).toBe('ROOT');
  });

  it('matches the extension case-insensitively', async () => {
    write('resources/images/UPPER.PNG', 'UP');
    const { res } = await request(startServer(createPlugin()), { url: '/images/UPPER.PNG' });

    expect(res.headers['Content-Type']).toBe('image/png');
  });

  it('supports Range requests on videos', async () => {
    const { res } = await request(startServer(createPlugin()), {
      url: '/video/clip.mp4',
      headers: { range: 'bytes=0-3' },
    });

    expect(res.headers['Content-Type']).toBe('video/mp4');
    expect(res.statusCode).toBe(206);
    expect(res.body()).toBe('0123');
  });

  it('honours the base for media URLs', async () => {
    const { res } = await request(startServer(createPlugin('/app/')), { url: '/app/images/room/a.png' });

    expect(res.body()).toBe('PNGDATA');
  });

  it.each([
    ['an unknown extension', '/images/room/data.xyz'],
    ['a missing file', '/images/room/missing.png'],
    ['a directory', '/images/room'],
    ['a path traversal', '/images/../src/js/secret.js'],
    ['an encoded path traversal', '/images/%2e%2e/src/js/secret.js'],
    ['a folder that is not served', '/src/js/secret.js'],
  ])('falls through for %s', async (_name, url) => {
    const { next } = await request(startServer(createPlugin()), { url });

    expect(next).toHaveBeenCalledOnce();
  });
});
