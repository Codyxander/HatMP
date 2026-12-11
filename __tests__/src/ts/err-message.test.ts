import { describe, it, expect } from 'vitest';
import { errMessage } from '@ts/err-message';

/**
 * errMessage turns any thrown value into a readable string.
 * Pure module, no DOM: runs in the default node environment.
 */
describe('errMessage', () => {
	it('returns the message of an Error', () => {
		expect(errMessage(new Error('boom'))).toBe('boom');
	});

	it('returns the message of an Error subclass', () => {
		class TypedError extends Error {}
		expect(errMessage(new TypedError('typed'))).toBe('typed');
	});

	it('returns "null" for null', () => {
		expect(errMessage(null)).toBe('null');
	});

	it('returns "undefined" for undefined', () => {
		expect(errMessage(undefined)).toBe('undefined');
	});

	it('serializes a plain object as JSON', () => {
		expect(errMessage({ code: 42, reason: 'disk' })).toBe('{"code":42,"reason":"disk"}');
	});

	it('serializes an array as JSON', () => {
		expect(errMessage(['a', 1])).toBe('["a",1]');
	});

	it('omits undefined-valued properties (JSON.stringify semantics)', () => {
		expect(errMessage({ a: undefined, b: 1 })).toBe('{"b":1}');
	});

	it('falls back to Object.prototype.toString for a circular object', () => {
		const circular: Record<string, unknown> = {};
		circular.self = circular;
		expect(errMessage(circular)).toBe('[object Object]');
	});

	it('falls back to Object.prototype.toString for a toJSON-unfriendly value', () => {
		const hostile = {
			toJSON() {
				throw new Error('nope');
			},
		};
		expect(errMessage(hostile)).toBe('[object Object]');
	});

	it('returns the string itself for a string', () => {
		expect(errMessage('plain failure')).toBe('plain failure');
	});

	it('returns the empty string for an empty string', () => {
		expect(errMessage('')).toBe('');
	});

	it('stringifies numbers', () => {
		expect(errMessage(404)).toBe('404');
		expect(errMessage(-1.5)).toBe('-1.5');
	});

	it('stringifies booleans', () => {
		expect(errMessage(false)).toBe('false');
		expect(errMessage(true)).toBe('true');
	});

	it('stringifies bigints', () => {
		expect(errMessage(BigInt('9007199254740993'))).toBe('9007199254740993');
	});

	it('stringifies symbols via toString', () => {
		expect(errMessage(Symbol('sym'))).toBe('Symbol(sym)');
	});

	it('returns [object Function] for a function', () => {
		expect(errMessage(() => 1)).toBe('[object Function]');
	});

	it('never returns the default [object Object] for a plain object', () => {
		expect(errMessage({})).not.toBe('[object Object]');
	});
});
