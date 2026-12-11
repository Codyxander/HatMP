import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockIsTauri, mockTauriFetch } from '../../setup.js';
import { httpFetch, HttpError } from '@tauri/http';

function jsonResponse(): Response {
	return new Response(JSON.stringify({ mock: true }), {
		status: 200,
		headers: { 'Content-Type': 'application/json' },
	});
}

describe('tauri/http', () => {
	beforeEach(() => {
		// setup.js's afterEach mockReset() wipes vi.fn() implementations:
		// re-establish the plugin mock defaults on every test.
		mockIsTauri.mockReturnValue(false);
		mockTauriFetch.mockResolvedValue(jsonResponse());
	});

	it('uses the browser fetch in a plain browser tab (isTauri() === false)', async () => {
		const browserFetch = vi.fn().mockResolvedValue(jsonResponse());
		vi.stubGlobal('fetch', browserFetch);
		const options: RequestInit = { method: 'POST', body: '{"a":1}' };

		const response = await httpFetch('https://example.com/api', options);

		expect(response.ok).toBe(true);
		expect(browserFetch).toHaveBeenCalledTimes(1);
		expect(browserFetch).toHaveBeenCalledWith('https://example.com/api', options);
		// The Tauri plugin must not be touched on the web code path
		expect(mockTauriFetch).not.toHaveBeenCalled();
	});

	it('uses the Tauri plugin fetch on native (isTauri() === true)', async () => {
		mockIsTauri.mockReturnValue(true);
		const options: RequestInit = { method: 'GET' };

		const response = await httpFetch('https://example.com/api', options);

		expect(response.ok).toBe(true);
		expect(mockTauriFetch).toHaveBeenCalledTimes(1);
		expect(mockTauriFetch).toHaveBeenCalledWith('https://example.com/api', options);
	});

	it('forwards no options when none are given', async () => {
		const browserFetch = vi.fn().mockResolvedValue(jsonResponse());
		vi.stubGlobal('fetch', browserFetch);

		await httpFetch('https://example.com/api');

		expect(browserFetch).toHaveBeenCalledWith('https://example.com/api', undefined);
	});

	it('wraps a failed browser request into an HttpError preserving the cause', async () => {
		const original = new Error('network down');
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(original));

		const err = await httpFetch('https://example.com/api').then(
			() => {
				throw new Error('expected the wrapped call to reject');
			},
			(e) => e,
		);

		expect(err).toBeInstanceOf(HttpError);
		expect((err as HttpError).name).toBe('HttpError');
		expect((err as HttpError).message).toBe('httpFetch: failed for "https://example.com/api"');
		expect((err as HttpError).cause).toBe(original);
	});

	it('wraps a failed plugin request into an HttpError on native', async () => {
		mockIsTauri.mockReturnValue(true);
		const original = new Error('blocked by capability scope');
		mockTauriFetch.mockRejectedValueOnce(original);

		const err = await httpFetch('https://example.com/api').then(
			() => {
				throw new Error('expected the wrapped call to reject');
			},
			(e) => e,
		);

		expect(err).toBeInstanceOf(HttpError);
		expect((err as HttpError).name).toBe('HttpError');
		expect((err as HttpError).message).toBe('httpFetch: failed for "https://example.com/api"');
		expect((err as HttpError).cause).toBe(original);
	});
});
