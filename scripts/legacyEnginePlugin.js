// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// Vite plugin that wires the legacy game engine (src/js/legacy/) into the app.
//
// The engine is a pile of classic scripts that share globals (`var`, implicit globals, load
// order), so it cannot be bundled as ES modules until it is migrated. Instead:
//   - `virtual:legacy-engine` exports LEGACY_SCRIPTS, the URLs of the classic scripts in the
//     order of original-js-loaded.txt (global.js, once migrated to an ES module, is imported by
//     main.js itself to set window.g: the list then skips it; until then it is a classic
//     script like the others);
//   - the scripts are served untouched at <base>legacy/<file> in dev, and copied there in the
//     build (the app CSP is `script-src 'self'`: no inline script, no eval, no blob:);
//   - src/js/legacyEngine.js loads them in order once jQuery is on window.
//
// Dev only: /images, /video and /fonts are served read-only from resources/ (or, failing that,
// from the repository root), because the engine
// still builds relative URLs like ./images/room/x.png. (Native builds read the assets from
// $APPLOCALDATA/assets and the web build from the CDN: that path rewriting belongs to the
// ES-module migration, not to this wiring.)
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';

const VIRTUAL_ID = 'virtual:legacy-engine';
const RESOLVED_ID = `\0${VIRTUAL_ID}`;
const URL_DIR = 'legacy/';
// Files meant to become ES modules imported by main.js: skipped once they are, loaded as classic
// scripts until then.
const ES_MODULE_CANDIDATES = new Set(['global.js']);
// An `import` or `export` statement at the start of a line: a syntax error in a classic script.
const ES_MODULE_SYNTAX = /^[\t ]*(?:import|export)\b/m;
const MEDIA_ROOTS = ['images', 'video', 'fonts'];

/** @type {Record<string, string>} */
const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

/**
 * Whether a candidate file has already been migrated to an ES module. A missing file counts as
 * classic: it stays in the list, where it is reported like any other missing script.
 * @param {string} file
 * @returns {Promise<boolean>}
 */
async function isEsModule(file) {
  try {
    return ES_MODULE_SYNTAX.test(await readFile(file, 'utf8'));
  } catch {
    return false;
  }
}

/**
 * Classic scripts of the engine, in load order, relative to src/js/legacy/.
 *
 * Existence is deliberately not checked here: stat-ing ~270 files while Vite is starting took
 * seconds. A missing file is a 404 in dev (the loader reports it) and a build error (readFile in
 * generatebundle). Only the few ES module candidates are read, to know whether to skip them.
 *
 * @param {string} orderFile original-js-loaded.txt
 * @param {string} engineDir src/js/legacy/
 * @returns {Promise<string[]>}
 */
async function readLoadOrder(orderFile, engineDir) {
  const lines = (await readFile(orderFile, 'utf8'))
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.endsWith('.js'));
  /** @type {Set<string>} */
  const migrated = new Set();
  for (const line of new Set(lines)) {
    if (ES_MODULE_CANDIDATES.has(line) && (await isEsModule(join(engineDir, line)))) migrated.add(line); // NOSONAR
  }
  return lines.filter((line) => !migrated.has(line));
}

/**
 * Resolves `relative` under `dir`, refusing anything that escapes it.
 * @param {string} dir
 * @param {string} relative
 * @returns {string | null}
 */
function safeJoin(dir, relative) {
  if (relative.includes('\0') || relative.split(/[\\/]/).includes('..')) return null;
  const target = resolve(dir, relative);
  return target.startsWith(dir + sep) ? target : null;
}

/**
 * First existing file for `relative` (e.g. `images/room/a.png`) among `dirs`, or null.
 * @param {string[]} dirs
 * @param {string} relative
 * @returns {Promise<string | null>}
 */
async function findMediaFile(dirs, relative) {
  for (const dir of dirs) {
    const file = safeJoin(dir, relative);
    if (!file) return null;
    try {
      if ((await stat(file)).isFile()) return file; // NOSONAR
    } catch {
      /* not in this directory: try the next one */
    }
  }
  return null;
}

/**
 * Streams a file, honouring a single Range (needed to seek in <video>).
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} file
 * @param {string} contentType
 */
async function sendFile(req, res, file, contentType) {
  let info;
  try {
    info = await stat(file);
  } catch {
    res.statusCode = 404;
    res.end();
    return;
  }
  if (!info.isFile()) {
    res.statusCode = 404;
    res.end();
    return;
  }
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Accept-Ranges', 'bytes');

  let start = 0;
  let end = info.size - 1;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), end);
    } else {
      start = Math.max(info.size - Number(range[2]), 0);
    }
    if (start > end || start >= info.size) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${info.size}`);
      res.end();
      return;
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${info.size}`);
  }
  res.setHeader('Content-Length', end - start + 1);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(file, { start, end })
    .on('error', () => res.destroy())
    .pipe(res);
}

/**
 * @param {{ root?: string }} [options]
 * @returns {import('vite').Plugin}
 */
export function legacyEnginePlugin(options = {}) {
  const root = options.root ?? process.cwd();
  const engineDir = join(root, 'src', 'js', 'legacy');
  // Media is looked up in resources/ first, then in the repository root (images/, video/, fonts/),
  // where the assets are when they were unpacked next to index.html instead of into resources/.
  const mediaDirs = [join(root, 'resources'), root];
  const orderFile = join(root, 'original-js-loaded.txt');
  let base = '/';

  // The browser asks for ~270 scripts at once: read the list once, not once per request.
  /** @type {Promise<string[]> | null} */
  let cachedOrder = null;
  /** @type {Promise<Set<string>> | null} */
  let cachedAllowed = null;
  const loadOrder = () => (cachedOrder ??= readLoadOrder(orderFile, engineDir));
  const loadAllowed = () => (cachedAllowed ??= loadOrder().then((list) => new Set(list)));
  const resetCache = () => {
    cachedOrder = null;
    cachedAllowed = null;
  };

  return {
    name: 'hatmp-legacy-engine',

    configResolved(config) {
      base = config.base.endsWith('/') ? config.base : `${config.base}/`;
    },

    buildStart() {
      resetCache();
    },

    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID;
      return null;
    },

    async load(id) {
      if (id !== RESOLVED_ID) return null;
      this.addWatchFile(orderFile);
      const urls = (await loadOrder()).map((rel) => `${base}${URL_DIR}${rel}`);
      return `export const LEGACY_SCRIPTS = ${JSON.stringify(urls)};\n`;
    },

    async generateBundle() {
      const scripts = await Promise.all(
        (await loadOrder()).map(async (rel) => ({ rel, source: await readFile(join(engineDir, rel)) }))
      );
      for (const { rel, source } of scripts) {
        this.emitFile({ type: 'asset', fileName: `${URL_DIR}${rel}`, source });
      }
    },

    configureServer(server) {
      const watched = engineDir.split(sep).join('/');
      const orderFileUnix = orderFile.split(sep).join('/');
      server.watcher.on('change', (file) => {
        const unix = file.split(sep).join('/');
        if (unix === orderFileUnix) resetCache();
        // The engine has no HMR: reload the page when one of its scripts changes.
        if (unix.startsWith(`${watched}/`)) server.ws.send({ type: 'full-reload' });
      });

      server.middlewares.use(async (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        const pathname = (req.url ?? '').split(/[?#]/)[0] ?? '';
        let decoded;
        try {
          decoded = decodeURIComponent(pathname);
        } catch {
          return next();
        }

        if (decoded.startsWith(`${base}${URL_DIR}`)) {
          const rel = decoded.slice(`${base}${URL_DIR}`.length);
          const file = (await loadAllowed()).has(rel) ? safeJoin(engineDir, rel) : null;
          if (!file) return next();
          return sendFile(req, res, file, 'text/javascript; charset=utf-8');
        }

        if (MEDIA_ROOTS.some((name) => decoded.startsWith(`${base}${name}/`))) {
          const type = MIME_TYPES[extname(decoded).toLowerCase()];
          const file = type ? await findMediaFile(mediaDirs, decoded.slice(base.length)) : null;
          if (!file || !type) return next();
          return sendFile(req, res, file, type);
        }
        return next();
      });
    },
  };
}
