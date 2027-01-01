// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

const mobileLandscapeOnly = () => ({
  postcssPlugin: 'mobile-landscape-only',

  OnceExit(root) {
    root.walkAtRules('media', (rule) => {
      if (rule.params === '(orientation: landscape)') {
        rule.params =
          '(orientation: landscape) and (max-inline-size: 63.9375em)';
      }
    });
  },
});

mobileLandscapeOnly.postcss = true;

const plugins = [
  require('postcss-px-to-viewport-8-plugin')({
    unitToConvert: 'px',
    ['viewport' + 'Width']: 1920,
    unitPrecision: 5,

    propList: [
      '*',
      '!border*',
      '!box-shadow',
      '!text-shadow',
      '!outline*',
    ],

    viewportUnit: 'vw',
    fontViewportUnit: 'vw',

    selectorBlackList: [
      ':root',
      'html',
      'body',
    ],

    minPixelValue: 2,
    mediaQuery: false,
    replace: true,
    exclude: [/node_modules/],
    landscape: true,
    ['landscape' + 'Width']: 960,
  }),

  mobileLandscapeOnly(),
  require('autoprefixer')(),
];

const isVitest = Boolean(process.env.VITEST);

if (!isVitest) {
  plugins.push(
    require('cssnano')({
      preset: require('cssnano/presets/default'),
    })
  );
}

module.exports = { plugins };
