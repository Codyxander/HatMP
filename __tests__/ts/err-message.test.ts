// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { describe, expect, it } from 'vitest';
import { errMessage } from '../../src/ts/err-message.ts';

const CODE = 4;
const ITEMS = [1, 2];
const ANSWER = 42;
const BIG = 10n;

describe('errMessage', () => {
  it('returns the message of an Error', () => {
    expect(errMessage(new TypeError('boom'))).toBe('boom');
  });

  it('returns "null" and "undefined" literally', () => {
    expect(errMessage(null)).toBe('null');
    expect(errMessage(undefined)).toBe('undefined');
  });

  it('serializes plain objects and arrays as JSON', () => {
    expect(errMessage({ code: CODE })).toBe(`{"code":${CODE}}`);
    expect(errMessage(ITEMS)).toBe('[1,2]');
  });

  it('falls back to the object tag when JSON.stringify throws', () => {
    const circular: Record<string, unknown> = {};
    circular['self'] = circular;
    expect(errMessage(circular)).toBe('[object Object]');
  });

  it('falls back to the object tag when JSON.stringify returns undefined', () => {
    expect(errMessage({ toJSON: () => undefined })).toBe('[object Object]');
  });

  it.each([
    ['text', 'text'],
    [ANSWER, '42'],
    [true, 'true'],
    [BIG, '10'],
  ])('stringifies the primitive %s', (value, expected) => {
    expect(errMessage(value)).toBe(expected);
  });

  it('stringifies a symbol', () => {
    expect(errMessage(Symbol('s'))).toBe('Symbol(s)');
  });

  it('describes a function with its object tag', () => {
    expect(errMessage(() => 1)).toBe('[object Function]');
  });
});
