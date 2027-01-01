// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';
import { normalizePath } from 'vite';

// JS plugin modules are not resolved to callable types by ESLint's typed parser here.

const srcDir = normalizePath(fileURLToPath(new URL('./src', import.meta.url)));
const tauriDir = normalizePath(fileURLToPath(new URL('./src/tauri', import.meta.url)));
const scssDir = normalizePath(fileURLToPath(new URL('./src/scss', import.meta.url)));
const tsDir = normalizePath(fileURLToPath(new URL('./src/ts', import.meta.url)));
const jsDir = normalizePath(fileURLToPath(new URL('./src/js', import.meta.url)));

// Minimum coverage thresholds (percent). Start low and raise gradually as tests are added.
const MIN_COVERAGE_PERCENT = 50;
const MIN_BRANCH_COVERAGE_PERCENT = 40;

// Parallel test workers: the CI runners are smaller than a dev machine.
const CI_MAX_WORKERS = 2;
const LOCAL_MAX_WORKERS = 4;

// Standalone on purpose (does not merge vite.config.ts): the build-only plugins
// (image optimizer, Sentry, legacy engine, visualizer) are useless under test
// and slow it down. Only the aliases are shared.
export default defineConfig({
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
      // Accepts "@js/" followed by a sub-path. Matches "@js/global.js", rejects "@js".
      // Tester: https://regex101.com/?regex=%5E%40js%5C%2F%28.%2B%29%24&flavor=javascript&testString=%40js%2Fglobal.js%0A%40js
      { find: /^@js\/(.+)$/, replacement: `${jsDir}/$1` },
      // Accepts "@/" followed by a path under src/. Matches "@/js/app", rejects "@" and "@ts/utils".
      // Tester: https://regex101.com/?regex=%5E%40%5C%2F%28.%2B%29%24&flavor=javascript&testString=%40%2Fjs%2Fapp%0A%40%0A%40ts%2Futils
      { find: /^@\/(.+)$/, replacement: `${srcDir}/$1` },
    ],
  },

  test: {
    // tsconfig.json declares "vitest/globals" in `types`
    globals: true,
    // `node` is the default (faster). A test that needs a DOM opts in to jsdom, which matches Tauri's
    // webview, with a `// @vitest-environment jsdom` comment at the top of the file.
    environment: 'node',
    setupFiles: ['./__tests__/setup.js'],
    include: ['__tests__/**/*.{test,spec}.{js,ts}', 'src/**/*.{test,spec}.{js,ts}'],
    exclude: ['node_modules', 'dist', 'src-tauri/target', 'src/legacy/**', 'cypress/**'],
    clearMocks: true,
    restoreMocks: true,
    // Undo vi.stubGlobal() / vi.stubEnv() after every test, so one test cannot leak into the next.
    unstubGlobals: true,
    unstubEnvs: true,
    // Parallel forks: ~4x faster than 1 worker; the CI runners are smaller, so cap them at 2.
    maxWorkers: process.env.CI ? CI_MAX_WORKERS : LOCAL_MAX_WORKERS,
    pool: 'forks',

    // In CI, add a JUnit XML report (read by GitHub Actions / test dashboards)
    // next to the console output. Locally, only the console output.
    reporters: process.env.CI ? ['default', 'junit'] : ['default'],
    outputFile: { junit: './reports/junit.xml' },

    coverage: {
      provider: 'istanbul',
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: 'coverage',
      // Start low and raise gradually as tests are added.
      thresholds: {
        lines: MIN_COVERAGE_PERCENT,
        functions: MIN_COVERAGE_PERCENT,
        statements: MIN_COVERAGE_PERCENT,
        branches: MIN_BRANCH_COVERAGE_PERCENT,
      },
      include: ['src/**/*.{js,ts}', 'scripts/**/*.js', 'website/**/*.js'],
      exclude: [
        // Original FF5 engine, not modernized or unit-tested.
        'src/legacy/**',
        'src/**/*.d.ts',
        'src/**/*.{test,spec}.{js,ts}',
        // One-off maintenance scripts, not worth unit-testing (kept in step with sonar.coverage.exclusions in build.yml).
        'scripts/clear-images.js',
        'scripts/package-assets.js',
        'scripts/sync-agents.js',
      ],
    },
  },
});
