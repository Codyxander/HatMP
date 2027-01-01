// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

import { sentryVitePlugin } from '@sentry/vite-plugin';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig, normalizePath, type Connect, type Plugin } from 'vite';
import packageJson from './package.json' with { type: 'json' };
import { createReadStream, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

// Set by the Tauri CLI for mobile development (`tauri android dev --host`): the dev server then
// listens on that address and the HMR WebSocket connects to it. Unset on desktop and in a browser,
// where the dev server stays on localhost.
const host = process.env.TAURI_DEV_HOST;

const appVersion = packageJson.version;
const releaseVersion = process.env.npm_package_version ?? appVersion;

const isDev = Boolean(process.env.TAURI_ENV_DEBUG);
const isAndroid = process.env.TAURI_ENV_PLATFORM === 'android' || process.env.ANDROID === 'true';
const isProductionBuild = process.env.NODE_ENV === 'production';
const webTarget =
  process.env.TAURI_ENV_PLATFORM === 'windows' || process.env.TAURI_ENV_PLATFORM === 'android'
    ? 'chrome105'
    : 'safari15';

const DEV_SERVER_PORT = 5173;
// Tauri's own HMR WebSocket port for mobile dev (the default of its `--host` flow).
const HMR_PORT = 1421;
const PREVIEW_PORT = 4173;
const TERSER_PASSES = 2;
const CHUNK_SIZE_WARNING_LIMIT_KB = 800;
const ASSETS_INLINE_LIMIT_BYTES = 2048;
const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.svg', '.webp', '.gif'];

const srcDir = normalizePath(fileURLToPath(new URL('./src', import.meta.url)));
const tauriDir = normalizePath(fileURLToPath(new URL('./src/tauri', import.meta.url)));
const scssDir = normalizePath(fileURLToPath(new URL('./src/scss', import.meta.url)));
const tsDir = normalizePath(fileURLToPath(new URL('./src/ts', import.meta.url)));
const jsDir = normalizePath(fileURLToPath(new URL('./src/js', import.meta.url)));

const resourcesDir = fileURLToPath(new URL('./resources', import.meta.url));
// Accepts URL paths under the media folders. Matches "/images/inv/time.png", rejects "/src/main.ts".
// Tester: https://regex101.com/?regex=%5E%5C%2F%28%3F%3Aimages%7Cfonts%7Cvideo%29%5C%2F&flavor=javascript&testString=%2Fimages%2Finv%2Ftime.png%0A%2Fsrc%2Fmain.ts
const RESOURCE_URL = /^\/(?:images|fonts|video)\//;
const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

/** True when `file` exists and is a regular file. A single stat avoids the exists-then-stat race. */
function isFile(file: string): boolean {
  try {
    // Callers only pass paths already confined to resources/ (see serveResources).
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Answers "/images/...", "/fonts/..." and "/video/..." with the matching file of resources/. */
const serveResources: Connect.NextHandleFunction = (req, res, next) => {
  const pathname = decodeURIComponent((req.url ?? '').split('?')[0] ?? '');
  if (!RESOURCE_URL.test(pathname)) return next();

  const file = resolve(resourcesDir, `.${pathname}`);
  // The resolved path must stay inside resources/ ("/images/../../package.json" is refused).
  const isInside = file.startsWith(resourcesDir + sep);
  if (!isInside || !isFile(file)) return next();

  res.setHeader('Content-Type', MIME_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream');
  // `file` was confined to resources/ above, so the non-literal path is safe.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  createReadStream(file).pipe(res);
};

/**
 * Dev and preview servers only: serve the game media of resources/ at the root of the site. The
 * legacy engine (src/legacy) builds paths like "./images/inv/time.png" that nothing else resolves in
 * a browser. Builds are untouched: Tauri ships resources/ as an external resource (see publicDir).
 */
function serveLocalResources(): Plugin {
  return {
    name: 'hatmp:serve-local-resources',
    configureServer(server) {
      server.middlewares.use(serveResources);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveResources);
    },
  };
}

export default defineConfig({
  clearScreen: false,

  // public/ only holds the favicon. Game media ships as an external Tauri resource
  // (see src-tauri/tauri.conf.json's bundle.resources) instead of being copied into
  // dist/ — resolved at runtime via pathResourceDir()/tauriConvertFileSrc()
  // (see src/ts/resource-loader.ts).
  publicDir: 'public',

  server: {
    port: DEV_SERVER_PORT,
    strictPort: true,
    host: host || false,
    hmr: host ? {
      protocol: 'ws', host, port: HMR_PORT,
    }
      : undefined,
    watch: {
      usePolling: isAndroid,
      ignored: [
        '**/src-tauri/**',
        '**/node_modules/**',
        '**/.git/**',
        '**/gen/**',
        // Game assets (15k+ files, never imported by Vite) and build output. With `usePolling`
        // (Android dev) every watched file is stat-ed on a timer, which starved the dev server.
        '**/resources/**',
        '**/dist/**',
      ],
    },
  },

  envPrefix: ['VITE_', 'TAURI_ENV_*'],

  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(releaseVersion),
  },

  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    copyPublicDir: true,

    // Keep in sync with the WebView engines represented in .browserslistrc.
    target: webTarget,
    cssTarget: webTarget,

    // Hidden: maps are generated for the Sentry upload but not referenced from the shipped JS.
    sourcemap: 'hidden',

    modulePreload: {
      polyfill: false,
    },

    minify: isDev ? false : 'terser',

    terserOptions: {
      compress: {
        drop_console: isDev ? false : ['log'],
        drop_debugger: true,
        passes: TERSER_PASSES,
      },
      mangle: {
        toplevel: true,
      },
      format: {
        comments: false,
      },
    },

    rolldownOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
      },

      output: {
        codeSplitting: {
          groups: [
            // Accepts any module path containing "@tauri-apps". Matches "/node_modules/@tauri-apps/api/core.js", rejects "/src/main.ts".
            // Tester: https://regex101.com/?regex=%40tauri-apps&flavor=javascript&testString=%2Fnode_modules%2F%40tauri-apps%2Fapi%2Fcore.js%0A%2Fsrc%2Fmain.ts
            { test: /@tauri-apps/, name: 'tauri' },
            // Scoped to jquery-ui/ui/ (its JS) only — NOT the whole jquery-ui/
            // package. main.ts has both a dynamic `import('jquery-ui')` (must
            // run after `window.jQuery` is set, see main.ts) and a *static*
            // `import 'jquery-ui/themes/base/all.css'`. A regex matching the
            // whole package would put both in this one named chunk, and the
            // static CSS import's reachability into it forces Rolldown to link
            // the chunk eagerly — hoisting the JS ahead of the dynamic import
            // and defeating the ordering the dynamic import exists for. Keeping
            // the CSS path out of this group (it falls into `vendor` instead,
            // harmlessly, since cssCodeSplit is off) avoids that eager edge.
            // Accepts the JS folder of jquery-ui only. Matches "/node_modules/jquery-ui/ui/widget.js", rejects "/node_modules/jquery-ui/themes/base/all.css".
            // Tester: https://regex101.com/?regex=node_modules%5C%2Fjquery-ui%5C%2Fui%5C%2F&flavor=javascript&testString=%2Fnode_modules%2Fjquery-ui%2Fui%2Fwidget.js%0A%2Fnode_modules%2Fjquery-ui%2Fthemes%2Fbase%2Fall.css
            { test: /node_modules\/jquery-ui\/ui\//, name: 'jquery-ui' },
            // Accepts any third-party module. Matches "/node_modules/jquery/dist/jquery.js", rejects "/src/main.ts".
            // Tester: https://regex101.com/?regex=node_modules&flavor=javascript&testString=%2Fnode_modules%2Fjquery%2Fdist%2Fjquery.js%0A%2Fsrc%2Fmain.ts
            { test: /node_modules/, name: 'vendor' },
          ],
        },

        chunkFileNames: 'assets/js/[name]-[hash].js',
        entryFileNames: 'assets/js/[name]-[hash].js',

        assetFileNames: ({ names }) => {
          if (names.length === 0) return 'assets/[name]-[hash][extname]';

          if (names.some((n) => IMAGE_EXTENSIONS.some((ext) => n.endsWith(ext)))) {
            return 'assets/images/[name]-[hash][extname]';
          }

          if (names.some((n) => n.endsWith('.css'))) {
            return 'assets/css/[name]-[hash][extname]';
          }

          return 'assets/[name]-[hash][extname]';
        },
      },
    },

    chunkSizeWarningLimit: CHUNK_SIZE_WARNING_LIMIT_KB,

    cssCodeSplit: false,

    assetsInlineLimit: ASSETS_INLINE_LIMIT_BYTES,
  },

  preview: {
    port: PREVIEW_PORT,
    host: 'localhost',
    strictPort: true,
    cors: true,
  },

  resolve: {
    alias: [
      // Accepts exactly the bare "@tauri" import. Matches "@tauri", rejects "@tauri/window".
      // Tester: https://regex101.com/?regex=%5E%40tauri%24&flavor=javascript&testString=%40tauri%0A%40tauri%2Fwindow
      { find: /^@tauri$/, replacement: `${tauriDir}/index.ts` },
      // Accepts "@tauri/" followed by a sub-path. Matches "@tauri/window", rejects "@tauri".
      // Tester: https://regex101.com/?regex=%5E%40tauri%5C%2F%28.%2B%29%24&flavor=javascript&testString=%40tauri%2Fwindow%0A%40tauri
      { find: /^@tauri\/(.+)$/, replacement: `${tauriDir}/$1` },
      // Accepts "@scss/" followed by a sub-path. Matches "@scss/main.scss", rejects "@scss".
      // Tester: https://regex101.com/?regex=%5E%40scss%5C%2F%28.%2B%29%24&flavor=javascript&testString=%40scss%2Fmain.scss%0A%40scss
      { find: /^@scss\/(.+)$/, replacement: `${scssDir}/$1` },
      // Accepts "@ts/" followed by a sub-path. Matches "@ts/utils", rejects "@ts".
      // Tester: https://regex101.com/?regex=%5E%40ts%5C%2F%28.%2B%29%24&flavor=javascript&testString=%40ts%2Futils%0A%40ts
      { find: /^@ts\/(.+)$/, replacement: `${tsDir}/$1` },
      // Accepts "@js/" followed by a sub-path. Matches "@js/legacy/app", rejects "@js".
      // Tester: https://regex101.com/?regex=%5E%40js%5C%2F%28.%2B%29%24&flavor=javascript&testString=%40js%2Flegacy%2Fapp%0A%40js
      { find: /^@js\/(.+)$/, replacement: `${jsDir}/$1` },
      // Accepts "@/" followed by a path under src/. Matches "@/js/app", rejects "@" and "@ts/utils".
      // Tester: https://regex101.com/?regex=%5E%40%5C%2F%28.%2B%29%24&flavor=javascript&testString=%40%2Fjs%2Fapp%0A%40%0A%40ts%2Futils
      { find: /^@\/(.+)$/, replacement: `${srcDir}/$1` },
    ],
  },

  dev: {
    sourcemap: { css: !isProductionBuild },
  },

  plugins: [
    serveLocalResources(),
    // Uploads the source maps to Sentry on production builds. Needs SENTRY_AUTH_TOKEN
    // (.env.sentry-build-plugin, git-ignored); without it the plugin only warns.
    ...(isProductionBuild
      ? [
        sentryVitePlugin({
          org: 'codyxander',
          project: 'hatmp',
          // Same value as `release` in src/instrument.js (VITE_APP_VERSION).
          release: { name: releaseVersion },
        }),
      ]
      : []),
    // Opt-in bundle composition report (see the bundle-optimizer skill) —
    // off by default so a plain `pnpm build` never pays for the
    // analysis pass or writes stats.html. Run via `pnpm build:analyze`.
    ...(process.env.ANALYZE === 'true'
      ? [
        visualizer({
          filename: 'stats.html',
          open: true,
          gzipSize: true,
          brotliSize: true,
        }),
      ]
      : []),
  ],
});
