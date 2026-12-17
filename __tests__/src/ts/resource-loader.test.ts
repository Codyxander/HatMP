// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mockIsTauri } from '../../setup.js';

/**
 * resource-loader resolves asset paths to URLs (web dev / web prod / native)
 * and hydrates [data-resource] images and CSS custom properties. The module
 * caches the native base dir in a module-level promise, so it is re-imported
 * with vi.resetModules() before each test.
 */

vi.mock('@tauri/core', () => ({
	tauriConvertFileSrc: vi.fn(),
}));
vi.mock('@tauri/path', () => ({
	pathJoin: vi.fn(),
	pathAppLocalDataDir: vi.fn(),
}));

let resourceUrl: typeof import('@ts/resource-loader')['resourceUrl'];
let resourceBaseUrl: typeof import('@ts/resource-loader')['resourceBaseUrl'];
let hydrateResourceImages: typeof import('@ts/resource-loader')['hydrateResourceImages'];
let hydrateResourceCssVars: typeof import('@ts/resource-loader')['hydrateResourceCssVars'];
let tauriConvertFileSrc: ReturnType<typeof vi.fn>;
let pathJoin: ReturnType<typeof vi.fn>;
let pathAppLocalDataDir: ReturnType<typeof vi.fn>;

async function importModule(): Promise<void> {
	const mod = await import('@ts/resource-loader');
	resourceUrl = mod.resourceUrl;
	resourceBaseUrl = mod.resourceBaseUrl;
	hydrateResourceImages = mod.hydrateResourceImages;
	hydrateResourceCssVars = mod.hydrateResourceCssVars;
}

beforeEach(async () => {
	vi.resetModules();
	document.body.innerHTML = '';
	mockIsTauri.mockReturnValue(false);

	const core = await import('@tauri/core');
	const path = await import('@tauri/path');
	tauriConvertFileSrc = vi.mocked(core.tauriConvertFileSrc);
	pathJoin = vi.mocked(path.pathJoin);
	pathAppLocalDataDir = vi.mocked(path.pathAppLocalDataDir);
	pathJoin.mockImplementation((...parts: string[]) => parts.join('/'));
	pathAppLocalDataDir.mockResolvedValue('/mock/local/data');

	await importModule();
});

afterEach(() => {
	document.body.innerHTML = '';
	document.documentElement.style.cssText = '';
	vi.unstubAllEnvs();
});

describe('resourceUrl — web dev server', () => {
	it('serves from / by relative path', async () => {
		await expect(resourceUrl('images/general/x.png')).resolves.toBe('/images/general/x.png');
		expect(pathAppLocalDataDir).not.toHaveBeenCalled();
	});
});

describe('resourceUrl — web production (CDN)', () => {
	it('prefixes the configured base URL with /web-assets/', async () => {
		vi.stubEnv('DEV', false);
		vi.stubEnv('VITE_ASSETS_BASE_URL', 'https://cdn.example.com');
		await expect(resourceUrl('images/general/x.png')).resolves.toBe(
			'https://cdn.example.com/web-assets/images/general/x.png'
		);
	});

	it('throws when VITE_ASSETS_BASE_URL is not configured', async () => {
		vi.stubEnv('DEV', false);
		vi.stubEnv('VITE_ASSETS_BASE_URL', undefined);
		await expect(resourceUrl('images/general/x.png')).rejects.toThrow(
			'resourceUrl: VITE_ASSETS_BASE_URL is not configured'
		);
	});
});

describe('resourceUrl — native (Tauri)', () => {
	it('returns an asset:// URL under $APPLOCALDATA/assets', async () => {
		mockIsTauri.mockReturnValue(true);
		tauriConvertFileSrc.mockImplementation((p: string) => `asset://localhost${p}`);
		await expect(resourceUrl('images/general/x.png')).resolves.toBe(
			'asset://localhost/mock/local/data/assets/images/general/x.png'
		);
		expect(pathJoin).toHaveBeenCalledWith('/mock/local/data', 'assets');
		expect(pathJoin).toHaveBeenCalledWith('/mock/local/data/assets', 'images/general/x.png');
	});

	it('caches the base dir: appLocalDataDir is called once across calls', async () => {
		mockIsTauri.mockReturnValue(true);
		tauriConvertFileSrc.mockImplementation((p: string) => `asset://localhost${p}`);
		await resourceUrl('a.png');
		await resourceUrl('b.png');
		expect(pathAppLocalDataDir).toHaveBeenCalledOnce();
	});
});

describe('resourceBaseUrl', () => {
	it('returns "/" on the web dev server', async () => {
		await expect(resourceBaseUrl()).resolves.toBe('/');
	});

	it('returns the CDN /web-assets/ prefix in web production', async () => {
		vi.stubEnv('DEV', false);
		vi.stubEnv('VITE_ASSETS_BASE_URL', 'https://cdn.example.com');
		await expect(resourceBaseUrl()).resolves.toBe('https://cdn.example.com/web-assets/');
	});

	it('throws when VITE_ASSETS_BASE_URL is not configured in web production', async () => {
		vi.stubEnv('DEV', false);
		vi.stubEnv('VITE_ASSETS_BASE_URL', undefined);
		await expect(resourceBaseUrl()).rejects.toThrow(
			'resourceBaseUrl: VITE_ASSETS_BASE_URL is not configured'
		);
	});

	it('returns the percent-encoded asset dir on native', async () => {
		mockIsTauri.mockReturnValue(true);
		tauriConvertFileSrc.mockImplementation((p: string) => `asset://localhost${p}`);
		await expect(resourceBaseUrl()).resolves.toBe('asset://localhost/mock/local/data/assets%2F');
	});
});

describe('hydrateResourceImages', () => {
	it('sets src on every [data-resource] element', async () => {
		const img1 = document.createElement('img');
		img1.dataset.resource = 'images/a.png';
		const img2 = document.createElement('img');
		img2.dataset.resource = 'images/b.png';
		document.body.append(img1, img2);

		await hydrateResourceImages();
		expect(img1.getAttribute('src')).toBe('/images/a.png');
		expect(img2.getAttribute('src')).toBe('/images/b.png');
	});

	it('skips elements without a data-resource value', async () => {
		const img = document.createElement('img');
		document.body.appendChild(img);
		await hydrateResourceImages();
		expect(img.hasAttribute('src')).toBe(false);
	});

	it('resolves nothing when there is no [data-resource] element', async () => {
		await expect(hydrateResourceImages()).resolves.toBeUndefined();
	});

	it('accepts a custom root element', async () => {
		const root = document.createElement('div');
		const img = document.createElement('img');
		img.dataset.resource = 'images/inner.png';
		root.appendChild(img);
		document.body.appendChild(root);

		const outside = document.createElement('img');
		outside.dataset.resource = 'images/outside.png';
		document.body.appendChild(outside);

		await hydrateResourceImages(root);
		expect(img.getAttribute('src')).toBe('/images/inner.png');
		expect(outside.hasAttribute('src')).toBe(false);
	});
});

describe('hydrateResourceCssVars', () => {
	it('sets url() custom properties on documentElement', async () => {
		await hydrateResourceCssVars({ '--cursor-image': { path: 'cursors/point.png' } });
		expect(
			document.documentElement.style.getPropertyValue('--cursor-image')
		).toBe("url('/cursors/point.png')");
	});

	it('appends the suffix after the url()', async () => {
		await hydrateResourceCssVars({
			'--cursor': { path: 'cursors/point.png', suffix: ', auto' },
		});
		expect(document.documentElement.style.getPropertyValue('--cursor')).toBe(
			"url('/cursors/point.png'), auto"
		);
	});

	it('sets several variables on a custom root', async () => {
		const root = document.createElement('div');
		await hydrateResourceCssVars(
			{
				'--a': { path: 'a.png' },
				'--b': { path: 'b.png' },
			},
			root
		);
		expect(root.style.getPropertyValue('--a')).toBe("url('/a.png')");
		expect(root.style.getPropertyValue('--b')).toBe("url('/b.png')");
	});
});
