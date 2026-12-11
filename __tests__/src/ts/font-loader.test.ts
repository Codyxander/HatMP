// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * loadFonts() resolves the two digital-7 font files through resourceUrl() and
 * injects one @font-face <style> into <head>. The work is memoized in a
 * module-level promise (success AND failure), so the module is re-imported
 * with vi.resetModules() before each test.
 */

vi.mock('@ts/resource-loader', () => ({
	resourceUrl: vi.fn(),
}));

type LoadFonts = typeof import('@ts/font-loader')['loadFonts'];

let loadFonts: LoadFonts;
let resourceUrl: ReturnType<typeof vi.fn>;

beforeEach(async () => {
	vi.resetModules();
	document.head.innerHTML = '';

	const resourceLoader = await import('@ts/resource-loader');
	resourceUrl = vi.mocked(resourceLoader.resourceUrl);
	resourceUrl.mockImplementation(async (relativePath: string) => `/assets/${relativePath}`);

	const fontLoader = await import('@ts/font-loader');
	loadFonts = fontLoader.loadFonts;
});

afterEach(() => {
	document.head.innerHTML = '';
});

describe('loadFonts', () => {
	it('appends a @font-face style for digital-7 with both formats', async () => {
		await loadFonts();

		const style = document.head.querySelector('style');
		expect(style).not.toBeNull();
		expect(style?.textContent).toContain("font-family: 'digital-7'");
		expect(style?.textContent).toContain("url('/assets/fonts/digital-7.woff2') format('woff2')");
		expect(style?.textContent).toContain("url('/assets/fonts/digital-7.woff') format('woff')");
		expect(style?.textContent).toContain('font-display: swap');
	});

	it('resolves both font URLs through resourceUrl', async () => {
		await loadFonts();
		expect(resourceUrl).toHaveBeenCalledTimes(2);
		expect(resourceUrl).toHaveBeenCalledWith('fonts/digital-7.woff2');
		expect(resourceUrl).toHaveBeenCalledWith('fonts/digital-7.woff');
	});

	it('memoizes the load: a second call injects no extra style', async () => {
		await loadFonts();
		await loadFonts();

		expect(resourceUrl).toHaveBeenCalledTimes(2); // still the first load's two calls
		expect(document.head.querySelectorAll('style')).toHaveLength(1);
	});

	it('rejects when a font URL cannot be resolved', async () => {
		resourceUrl.mockRejectedValue(new Error('no CDN configured'));

		await expect(loadFonts()).rejects.toThrow('no CDN configured');
		expect(document.head.querySelector('style')).toBeNull();
	});

	it('memoizes the rejection: a later call returns the same failure', async () => {
		resourceUrl.mockRejectedValue(new Error('offline'));
		await expect(loadFonts()).rejects.toThrow('offline');

		resourceUrl.mockResolvedValue('/assets/fonts/digital-7.woff2');
		// The cached rejected promise wins: the new mock value is never used.
		await expect(loadFonts()).rejects.toThrow('offline');
		expect(document.head.querySelector('style')).toBeNull();
	});

	it('injects the style only after both URLs have resolved', async () => {
		let resolveWoff2: (value: string) => void = () => {};
		resourceUrl.mockImplementation((relativePath: string) =>
			relativePath.endsWith('.woff2')
				? new Promise<string>((resolve) => {
						resolveWoff2 = resolve;
					})
				: Promise.resolve('/assets/fonts/digital-7.woff')
		);

		const pending = loadFonts();
		expect(document.head.querySelector('style')).toBeNull();

		resolveWoff2('/assets/fonts/digital-7.woff2');
		await pending;
		expect(document.head.querySelectorAll('style')).toHaveLength(1);
	});
});
