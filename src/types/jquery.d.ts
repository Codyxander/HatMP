// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

declare global {
  interface Window {
    $: JQueryStatic;
    jQuery: JQueryStatic;
  }

  /** The game state: created by src/js/legacy/global.ts, which also publishes it here for the classic scripts. */
  // `var` (not `const`) is required to type a property of `globalThis`.
  var g: import('@ts/global.ts').GameState;

  /**
   * Decode and applies an exported save string. Defined by the game logic
   * (game-vars.js) once loaded, hence possibly undefined.
   */
  // `var` (not `left`/`const`) is required to type a property of `globalThis`.
  var loadExportData: ((data: string) => void) | undefined;

  // Prototype extensions installed by global.js.
  interface Number {
    /** True when the number is above the lower bound and at most the upper bound (either order). */
    between(a: number, b: number): boolean;
  }
  interface String {
    capitalize(): string;
  }
}

export {};
