import path from 'node:path';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import pluginN from 'eslint-plugin-n';
import pluginSecurity from 'eslint-plugin-security';
import pluginNoUnsanitized from 'eslint-plugin-no-unsanitized';

const NODE_TOOLING_SCRIPTS = [
  '.claude/**/*.{js,js,cjs}',
  '.codex/**/*.{js,js,cjs}',
  '.vibe/**/*.{js,js,cjs}',
  'scripts/**/*.{js,js,cjs}',
];

export default defineConfig([
  {
    ignores: [
      'src-tauri/target/**',
      'src-tauri/gen/**',
      // Third-party plugin copies (see [patch.crates-io] in src-tauri/Cargo.toml), incl. minified scripts.
      'src-tauri/vendor/**',
      'dist/**',
      'coverage/**',
      // Local state of wrangler dev (git-ignored).
      '.wrangler/**',
      'playwright-report/**',
      'test-results/**',
      // Templates of a Cloudflare Worker site (browser/Worker code, not Node tooling), copied into
      // site/ by the create-download-portal skill; `.agents/` holds their generated copy.
      '.claude/skills/create-download-portal/templates/**',
      '.agents/**',
      // Original FF5 engine, kept as-is while it drives the game:
      // it is linted neither by `lint:js` nor here, and must not be modernized.
      'src/legacy/**',
    ],
  },
  { files: ['**/*.js'], languageOptions: { globals: globals.browser } },
  { files: NODE_TOOLING_SCRIPTS, languageOptions: { globals: globals.node } },
  {
    'files': ['__tests__/**/*.{js,js,cjs}'],
    'languageOptions': { globals: globals.vitest },
  },
  {
    files: ['cypress/e2e/**/*.{js,js,cjs}'],
    languageOptions: {
      globals: {
        ...globals.mocha,
        Cypress: 'readonly',
        cy: 'readonly',
      },
    },
  },

  {
    // Tests of the Node tooling scripts (scripts/): they run in Node, not in jsdom.
    'files': ['__tests__/vitest/**/*.js'],
    'languageOptions': { globals: { ...globals.vitest, ...globals.node } },
  },
  {
    files: ['**/*.js'],
    plugins: { js },
    extends: ['js/recommended'],
    rules: {
      quotes: ['error', 'single', { avoidEscape: true }],
      'no-var': 'error',
    },
  },
  {
    // TypeScript files (.d.ts declarations, *.config.ts). typescript-eslint and the CLI
    // typecheck use different compilers: typescript-eslint needs the classic JS API, so the
    // `typescript` package is aliased to `@typescript/typescript6` (TS 6, binary `tsc6`), while
    // `tsc --noEmit` runs TS 7 from the `@typescript/native` alias.
    files: ['**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      quotes: ['error', 'single', { avoidEscape: true }],
    },
  },

  // `configs.recommended` is the legacy (eslintrc) preset: flat config needs `flat/recommended`.
  pluginN.configs['flat/recommended'],
  {
    // package.json has no `engines` field, so eslint-plugin-n would assume Node >=16 and flag
    // stable APIs (navigator, import.meta.dirname, Response) as experimental.
    settings: { n: { version: '>=26.14.0' } },
  },
  {
    // eslint-plugin-n resolves imports like Node does and knows nothing of the Vite aliases.
    // Keep this list in sync with `resolve.alias` in vite.config.ts and `paths` in tsconfig.json.
    // Applies to src/ and to the mirrored tests under __tests__/ that import through the aliases.
    files: ['src/**/*.{js,ts}', '__tests__/**/*.{js,ts}'],
    rules: {
      'n/no-missing-import': ['error', {
        resolverConfig: {
          alias: {
            '@tauri$': path.join(import.meta.dirname, 'src/tauri/index.ts'),
            '@tauri': path.join(import.meta.dirname, 'src/tauri'),
            '@scss': path.join(import.meta.dirname, 'src/scss'),
            '@ts': path.join(import.meta.dirname, 'src/ts'),
            '@js': path.join(import.meta.dirname, 'src/js'),
          },
        },
      }],
    },
  },
  pluginSecurity.configs.recommended,
  pluginNoUnsanitized.configs.recommended,
  {
    files: NODE_TOOLING_SCRIPTS,
    rules: {
      'security/detect-non-literal-fs-filename': 'off',
      'security/detect-object-injection': 'off',
      // CLI scripts and hooks report their result through the exit code.
      'n/no-process-exit': 'off',
    },
  },
  {
    // The tests run in jsdom and use (or fake) `navigator`, `localStorage` and `Storage`:
    // browser globals, not Node's.
    files: ['__tests__/**/*.{js,ts}'],
    rules: { 'n/no-unsupported-features/node-builtins': 'off' },
  },
  {
    // The app runs in a webview, and the download site in visitors' browsers, not in Node:
    // `navigator` and the other Web APIs are not experimental there (same reasoning as
    // __tests__/setup.js above).
    files: ['src/**/*.ts', 'website/**/*.js'],
    rules: { 'n/no-unsupported-features/node-builtins': 'off' },
  },
  {
    files: ['__tests__/**/*.{js,ts,cjs}'],
    rules: {
      'security/detect-object-injection': 'off',
      'security/detect-non-literal-fs-filename': 'off',
    },
  },
])
