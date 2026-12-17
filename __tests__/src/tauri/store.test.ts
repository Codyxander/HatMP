// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { mockIsTauri, MockTauriStore } from '../../setup.js';
import { Store } from '@tauri-apps/plugin-store';
import { storeGet, storeSet, storeDelete, storeClear, storeKeys, StoreError } from '@tauri/store';

describe('tauri/store', () => {
	describe('web fallback (isTauri() === false, localStorage backend)', () => {
		it('storeSet writes a JSON entry namespaced by the store path', async () => {
			await storeSet('settings', 'theme', 'dark');

			expect(localStorage.getItem('tauri-store:settings:theme')).toBe('"dark"');
		});

		it('storeSet serializes objects to JSON', async () => {
			await storeSet('settings', 'player', { hp: 10, name: 'Hat' });

			expect(localStorage.getItem('tauri-store:settings:player')).toBe('{"hp":10,"name":"Hat"}');
		});

		it('storeGet reads back a written value', async () => {
			await storeSet('settings', 'theme', 'dark');

			expect(await storeGet('settings', 'theme')).toBe('dark');
		});

		it('storeGet returns null for an absent key', async () => {
			expect(await storeGet('settings', 'missing')).toBeNull();
		});

		it('storeGet parses a value written by another storeSet call', async () => {
			await storeSet('settings', 'player', { hp: 10 });

			expect(await storeGet('settings', 'player')).toEqual({ hp: 10 });
		});

		it('storeDelete removes only the requested key', async () => {
			await storeSet('settings', 'a', 1);
			await storeSet('settings', 'b', 2);

			await storeDelete('settings', 'a');

			expect(await storeGet('settings', 'a')).toBeNull();
			expect(await storeGet('settings', 'b')).toBe(2);
		});

		it('storeClear removes only the keys of the given store namespace', async () => {
			await storeSet('settings', 'a', 1);
			await storeSet('settings', 'b', 2);
			await storeSet('other-store', 'c', 3);
			localStorage.setItem('unrelated', 'keep-me');

			await storeClear('settings');

			expect(await storeGet('settings', 'a')).toBeNull();
			expect(await storeGet('settings', 'b')).toBeNull();
			expect(await storeGet('other-store', 'c')).toBe(3);
			expect(localStorage.getItem('unrelated')).toBe('keep-me');
		});

		it('storeKeys lists the namespace keys with the prefix stripped', async () => {
			await storeSet('settings', 'theme', 'dark');
			await storeSet('settings', 'volume', 0.5);
			await storeSet('other-store', 'c', 3);

			expect(await storeKeys('settings')).toEqual(['theme', 'volume']);
		});

		it('storeKeys returns an empty array for an empty store', async () => {
			expect(await storeKeys('settings')).toEqual([]);
		});

		it('wraps a localStorage failure into a StoreError preserving the cause', async () => {
			const original = new Error('storage denied');
			// vi.spyOn cannot intercept jsdom's localStorage methods — replace the
			// whole global (unstubGlobals in vitest.config.ts restores it).
			vi.stubGlobal('localStorage', {
				length: 0,
				key: () => null,
				getItem: vi.fn(() => null),
				setItem: vi.fn(() => {
					throw original;
				}),
				removeItem: vi.fn(),
				clear: vi.fn(),
			});

			const err = await storeSet('settings', 'theme', 'dark').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(StoreError);
			expect((err as StoreError).name).toBe('StoreError');
			expect((err as StoreError).message).toBe('storeSet: failed for "theme" in "settings"');
			expect((err as StoreError).cause).toBe(original);
		});
	});

	describe('native path (isTauri() === true, Tauri Store plugin)', () => {
		beforeEach(() => {
			mockIsTauri.mockReturnValue(true);
		});

		it('loads the store file and writes through it', async () => {
			const loadSpy = vi.spyOn(Store, 'load');

			await storeSet('settings', 'theme', 'dark');

			expect(loadSpy).toHaveBeenCalledWith('settings');
			const instance = MockTauriStore.instances.get('settings');
			expect(instance?.data).toEqual({ theme: 'dark' });
		});

		it('storeGet reads back a value written by storeSet (shared store instance)', async () => {
			await storeSet('settings', 'theme', 'dark');
			await storeSet('settings', 'volume', 0.5);

			expect(await storeGet('settings', 'theme')).toBe('dark');
			expect(await storeGet('settings', 'volume')).toBe(0.5);
			expect(await storeGet('settings', 'missing')).toBeNull();
		});

		it('storeKeys lists the keys held by the Tauri store', async () => {
			await storeSet('settings', 'theme', 'dark');
			await storeSet('settings', 'volume', 0.5);

			expect(await storeKeys('settings')).toEqual(['theme', 'volume']);
		});

		it('storeDelete removes the key from the Tauri store', async () => {
			await storeSet('settings', 'theme', 'dark');

			await storeDelete('settings', 'theme');

			expect(await storeGet('settings', 'theme')).toBeNull();
		});

		it('storeClear empties the Tauri store', async () => {
			await storeSet('settings', 'theme', 'dark');

			await storeClear('settings');

			expect(await storeKeys('settings')).toEqual([]);
		});

		it('wraps a failed Store.load into a StoreError preserving the cause', async () => {
			const original = new Error('io failure');
			vi.spyOn(Store, 'load').mockRejectedValueOnce(original);

			const err = await storeGet('settings', 'theme').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(StoreError);
			expect((err as StoreError).name).toBe('StoreError');
			expect((err as StoreError).message).toBe('storeGet: failed for "theme" in "settings"');
			expect((err as StoreError).cause).toBe(original);
		});

		it('wraps a failed store.set into a StoreError', async () => {
			await storeSet('settings', 'seed', 1); // creates the shared instance
			const instance = MockTauriStore.instances.get('settings');
			const original = new Error('set refused');
			if (!instance) throw new Error('store instance missing');
			vi.spyOn(instance, 'set').mockRejectedValueOnce(original);

			const err = await storeSet('settings', 'theme', 'dark').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(StoreError);
			expect((err as StoreError).message).toBe('storeSet: failed for "theme" in "settings"');
			expect((err as StoreError).cause).toBe(original);
		});
	});
});
