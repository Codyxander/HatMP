import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
	ManifestError,
	getAssetsBaseUrl,
	getAssetsDir,
	fetchRemoteManifest,
	readLocalState,
	writeLocalState,
	diffPacks,
	resolvePackDescriptor,
	type RemoteManifest,
	type LocalState,
} from '@ts/manifestIO';
import { httpFetch } from '@tauri/http';
import { pathJoin, pathAppLocalDataDir } from '@tauri/path';
import { fsReadText, fsWriteText, fsExists, fsMkdir } from '@tauri/fs';
import { logWarn } from '@tauri/log';

/**
 * manifestIO: remote manifest fetch (with unsafe-id filtering), local
 * state.json read/write, pack diffing and per-platform descriptor resolution.
 * Pure module (no DOM): runs in the default node environment.
 */

vi.mock('@tauri/http', () => ({
	httpFetch: vi.fn(),
}));
vi.mock('@tauri/path', () => ({
	pathJoin: vi.fn(),
	pathAppLocalDataDir: vi.fn(),
}));
vi.mock('@tauri/fs', () => ({
	fsReadText: vi.fn(),
	fsWriteText: vi.fn(),
	fsExists: vi.fn(),
	fsMkdir: vi.fn(),
}));
vi.mock('@tauri/log', () => ({
	logWarn: vi.fn(),
}));

const pack = (id: string, version = 1) => ({
	id,
	version,
	url: `packs/${id}.zip`,
	sha256: `sha-${id}`,
	size: 1000,
	path: `packs/${id}`,
});

const json = (packs: unknown[]): Response =>
	new Response(JSON.stringify({ packs }), { status: 200, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
	vi.mocked(pathJoin).mockImplementation(async (...parts: string[]) => parts.join('/'));
	vi.mocked(pathAppLocalDataDir).mockResolvedValue('/mock/local/data');
	vi.stubEnv('VITE_ASSETS_BASE_URL', 'https://cdn.example.com');
});

describe('ManifestError', () => {
	it('keeps an Error cause as-is and exposes the HTTP status', () => {
		const cause = new Error('connection reset');
		const err = new ManifestError('fetchRemoteManifest: request failed', cause, 503);
		expect(err.name).toBe('ManifestError');
		expect(err.message).toBe('fetchRemoteManifest: request failed');
		expect(err.cause).toBe(cause);
		expect(err.status).toBe(503);
	});

	it('wraps a non-Error cause into an Error via errMessage', () => {
		const err = new ManifestError('wrapped', 'plain string cause');
		expect(err.cause).toBeInstanceOf(Error);
		expect((err.cause as Error).message).toBe('plain string cause');
		expect(err.status).toBeUndefined();
	});
});

describe('getAssetsBaseUrl', () => {
	it('returns VITE_ASSETS_BASE_URL when configured', () => {
		expect(getAssetsBaseUrl()).toBe('https://cdn.example.com');
	});

	it('returns undefined when not configured', () => {
		vi.stubEnv('VITE_ASSETS_BASE_URL', undefined);
		expect(getAssetsBaseUrl()).toBeUndefined();
	});
});

describe('getAssetsDir', () => {
	it('joins the app local data dir with "assets"', async () => {
		await expect(getAssetsDir()).resolves.toBe('/mock/local/data/assets');
		expect(pathAppLocalDataDir).toHaveBeenCalledOnce();
		expect(pathJoin).toHaveBeenCalledWith('/mock/local/data', 'assets');
	});
});

describe('fetchRemoteManifest', () => {
	it('throws a ManifestError when no base URL is configured', async () => {
		vi.stubEnv('VITE_ASSETS_BASE_URL', undefined);
		await expect(fetchRemoteManifest()).rejects.toThrow(ManifestError);
		await expect(fetchRemoteManifest()).rejects.toThrow('VITE_ASSETS_BASE_URL is not configured');
		expect(httpFetch).not.toHaveBeenCalled();
	});

	it('requests manifest.json under the base URL', async () => {
		vi.mocked(httpFetch).mockResolvedValue(json([]));
		const manifest = await fetchRemoteManifest('https://cdn.example.com');
		expect(httpFetch).toHaveBeenCalledWith('https://cdn.example.com/manifest.json');
		expect(manifest.packs).toEqual([]);
	});

	it('wraps a network failure in a ManifestError without status', async () => {
		vi.mocked(httpFetch).mockRejectedValue(new Error('network down'));
		const err = await fetchRemoteManifest().catch((e: unknown) => e);
		expect(err).toBeInstanceOf(ManifestError);
		expect((err as ManifestError).message).toBe('fetchRemoteManifest: request failed');
		expect((err as ManifestError).status).toBeUndefined();
		expect((err as ManifestError).cause).toBeInstanceOf(Error);
	});

	it('throws a ManifestError carrying the HTTP status on a non-OK response', async () => {
		vi.mocked(httpFetch).mockResolvedValue(new Response('forbidden', { status: 403 }));
		const err = await fetchRemoteManifest().catch((e: unknown) => e);
		expect(err).toBeInstanceOf(ManifestError);
		expect((err as ManifestError).message).toBe('fetchRemoteManifest: HTTP 403');
		expect((err as ManifestError).status).toBe(403);
	});

	it('drops packs with an unsafe id and warns', async () => {
		vi.mocked(httpFetch).mockResolvedValue(
			json([pack('safe'), pack('__proto__'), pack('constructor'), pack('prototype')])
		);
		const manifest = await fetchRemoteManifest();
		expect(manifest.packs.map((p) => p.id)).toEqual(['safe']);
		expect(logWarn).toHaveBeenCalledOnce();
	});

	it('does not warn when every id is safe', async () => {
		vi.mocked(httpFetch).mockResolvedValue(json([pack('a'), pack('b')]));
		await fetchRemoteManifest();
		expect(logWarn).not.toHaveBeenCalled();
	});

	it('propagates a JSON parse failure (malformed body)', async () => {
		vi.mocked(httpFetch).mockResolvedValue(new Response('not json', { status: 200 }));
		await expect(fetchRemoteManifest()).rejects.toThrow();
	});
});

describe('readLocalState', () => {
	it('returns a fresh state when state.json does not exist', async () => {
		vi.mocked(fsExists).mockResolvedValue(false);
		await expect(readLocalState()).resolves.toEqual({ packs: {} });
		expect(fsReadText).not.toHaveBeenCalled();
	});

	it('parses the stored JSON', async () => {
		vi.mocked(fsExists).mockResolvedValue(true);
		vi.mocked(fsReadText).mockResolvedValue(
			JSON.stringify({ packs: { a: { version: 3, sha256: 'sha', installedAt: '2024-01-01T00:00:00Z' } } })
		);
		const state = await readLocalState();
		expect(Object.keys(state.packs)).toEqual(['a']);
		expect(state.packs.a?.version).toBe(3);
	});

	it('falls back to a fresh state on corrupt JSON and warns', async () => {
		vi.mocked(fsExists).mockResolvedValue(true);
		vi.mocked(fsReadText).mockResolvedValue('{"packs": {"a": '); // truncated mid-write
		const state = await readLocalState();
		expect(state).toEqual({ packs: {} });
		expect(logWarn).toHaveBeenCalledOnce();
		expect(String(vi.mocked(logWarn).mock.calls[0]?.[0])).toContain('is corrupt');
	});

	it('reads the state from $APPLOCALDATA/assets/state.json', async () => {
		vi.mocked(fsExists).mockResolvedValue(false);
		await readLocalState();
		expect(fsExists).toHaveBeenCalledWith('/mock/local/data/assets/state.json');
	});
});

describe('writeLocalState', () => {
	it('creates the assets dir then writes pretty-printed JSON', async () => {
		const state: LocalState = { packs: { a: { version: 1, sha256: 's', installedAt: 'now' } } };
		await writeLocalState(state);

		expect(fsMkdir).toHaveBeenCalledWith('/mock/local/data/assets', { recursive: true });
		expect(fsWriteText).toHaveBeenCalledWith(
			'/mock/local/data/assets/state.json',
			JSON.stringify(state, null, 2)
		);
	});
});

describe('diffPacks', () => {
	const manifest: RemoteManifest = { packs: [pack('up-to-date', 2), pack('outdated', 1), pack('new')] };

	it('returns packs that are missing or at an older version', () => {
		const local: LocalState = {
			packs: {
				'up-to-date': { version: 2, sha256: 'x', installedAt: '' },
				outdated: { version: 0, sha256: 'x', installedAt: '' },
			},
		};
		expect(diffPacks(manifest, local).map((p) => p.id)).toEqual(['outdated', 'new']);
	});

	it('returns every pack when nothing is installed', () => {
		expect(diffPacks(manifest, { packs: {} })).toHaveLength(3);
	});

	it('returns nothing when every pack matches its installed version', () => {
		const local: LocalState = {
			packs: {
				'up-to-date': { version: 2, sha256: 'x', installedAt: '' },
				outdated: { version: 1, sha256: 'x', installedAt: '' },
				new: { version: 1, sha256: 'x', installedAt: '' },
			},
		};
		expect(diffPacks(manifest, local)).toEqual([]);
	});
});

describe('resolvePackDescriptor', () => {
	it('returns the android descriptor on android when the pack has one', () => {
		const p = { ...pack('a'), android: { url: 'android/a.zip', sha256: 'sha-a', size: 500 } };
		expect(resolvePackDescriptor(p, 'android')).toEqual({
			url: 'android/a.zip',
			sha256: 'sha-a',
			size: 500,
		});
	});

	it('falls back to the pack itself on android without an android descriptor', () => {
		const p = pack('a');
		expect(resolvePackDescriptor(p, 'android')).toBe(p);
	});

	it('returns the pack itself on other platforms even with an android descriptor', () => {
		const p = { ...pack('a'), android: { url: 'android/a.zip', sha256: 'sha-a', size: 500 } };
		expect(resolvePackDescriptor(p, 'windows')).toBe(p);
	});
});
