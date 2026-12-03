// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { sentryVitePlugin } from '@sentry/vite-plugin';
import { visualizer } from 'rollup-plugin-visualizer';
import { ViteImageOptimizer } from 'vite-plugin-image-optimizer';
import { defineConfig, normalizePath } from 'vite';
import packageJson from './package.json' with { type: 'json' };
import { fileURLToPath, URL } from 'node:url';
import { legacyEnginePlugin } from './scripts/legacyEnginePlugin.js';

// Set by the Tauri CLI for mobile development (`tauri android dev --host`): the dev server then
// listens on that address and the HMR WebSocket connects to it. Unset on desktop and in a browser,
// where the dev server stays on localhost.
const host = process.env.TAURI_DEV_HOST;

const appVersion = packageJson.version;
// `pnpm run` does not set npm_package_version (npm does): fall back to package.json.
// Shared by VITE_APP_VERSION (read by src/instrument.js) and the Sentry release of the source maps.
const releaseVersion = process.env.npm_package_version ?? appVersion;

// `legacyEnginePlugin` is typed by the `@returns {import('vite').Plugin}` JSDoc in
// scripts/legacyEnginePlugin.js — no cast or type import needed here, which ESLint's
// parser (espree) cannot read in a .ts config file.

const isDev = Boolean(process.env.TAURI_ENV_DEBUG);
const isAndroid = process.env.TAURI_ENV_PLATFORM === 'android' || process.env.ANDROID === 'true';
const isProductionBuild = process.env.NODE_ENV === 'production';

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

    // Keep in sync with the minimum versions in .browserslistrc.
    target: ['edge152', 'chrome153', 'firefox155'],
    cssTarget: ['edge152', 'chrome153', 'firefox155'],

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
            // Accepts any module path containing "@tauri-apps". Matches "/node_modules/@tauri-apps/api/core.js", rejects "/src/main.js".
            // Tester: https://regex101.com/?regex=%40tauri-apps&flavor=javascript&testString=%2Fnode_modules%2F%40tauri-apps%2Fapi%2Fcore.js%0A%2Fsrc%2Fmain.js
            { test: /@tauri-apps/, name: 'tauri' },
            // Scoped to jquery-ui/ui/ (its JS) only — NOT the whole jquery-ui/
            // package. main.js has both a dynamic `import('jquery-ui')` (must
            // run after `window.jQuery` is set, see main.js) and a *static*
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
            // Accepts any third-party module. Matches "/node_modules/jquery/dist/jquery.js", rejects "/src/main.js".
            // Tester: https://regex101.com/?regex=node_modules&flavor=javascript&testString=%2Fnode_modules%2Fjquery%2Fdist%2Fjquery.js%0A%2Fsrc%2Fmain.js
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
      // Accepts "@/" followed by a path under src/. Matches "@/js/app", rejects "@" and "@ts/utils".
      // Tester: https://regex101.com/?regex=%5E%40%5C%2F%28.%2B%29%24&flavor=javascript&testString=%40%2Fjs%2Fapp%0A%40%0A%40ts%2Futils
      { find: /^@\/(.+)$/, replacement: `${srcDir}/$1` },
    ],
  },

  dev: {
    sourcemap: { css: !isProductionBuild },
  },

  plugins: [
    ViteImageOptimizer(),
    // Serves/copies the legacy engine's classic scripts and exposes `virtual:legacy-engine`.
    legacyEnginePlugin(),
    // Uploads the source maps to Sentry on production builds. Needs SENTRY_AUTH_TOKEN
    // (.env.sentry-build-plugin, git-ignored); without it the plugin only warns.
    ...(isProductionBuild
      ? [
        sentryVitePlugin({
          org: 'alexandre69coder',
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
