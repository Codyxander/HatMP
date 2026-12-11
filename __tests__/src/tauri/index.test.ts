import { describe, it, expect, beforeEach } from 'vitest';
import { mockInvoke, mockEmit, mockPlatform, BaseDirectory, StateFlags } from '../../setup.js';
import * as Tauri from '@tauri';

const WRAPPED_FUNCTIONS = [
	// core
	'tauriInvoke',
	'tauriConvertFileSrc',
	// asset-sync
	'downloadAndExtractPack',
	'availableDiskSpace',
	// path
	'pathJoin',
	'pathAppLocalDataDir',
	// event
	'eventListen',
	'eventEmit',
	// log
	'logTrace',
	'logDebug',
	'logInfo',
	'logWarn',
	'logError',
	// store
	'storeGet',
	'storeSet',
	'storeDelete',
	'storeClear',
	'storeKeys',
	// dialog
	'dialogOpen',
	'dialogSave',
	'dialogMessage',
	'dialogAsk',
	'dialogConfirm',
	// fs
	'fsReadText',
	'fsWriteText',
	'fsWriteFile',
	'fsReadFile',
	'fsExists',
	'fsRemove',
	'fsMkdir',
	'fsReadDir',
	// http
	'httpFetch',
	// notification
	'notificationSend',
	'notificationIsPermissionGranted',
	'notificationRequestPermission',
	// opener
	'openerOpenUrl',
	'openerOpenPath',
	'openerRevealItemInDir',
	// os
	'osPlatform',
	'osVersion',
	'osArch',
	// process
	'processExit',
	'processRelaunch',
	// window-state
	'windowStateRestore',
	'windowStateSave',
	// keep-screen-on
	'keepScreenOn',
	'keepScreenOff',
	// updater
	'updaterCheck',
	'updaterDownloadAndInstall',
	'updaterClose',
] as const;

const ERROR_CLASSES = [
	'CoreError',
	'AssetSyncError',
	'PathError',
	'EventError',
	'LogError',
	'StoreError',
	'DialogError',
	'FsError',
	'HttpError',
	'NotificationError',
	'OpenerError',
	'OsError',
	'ProcessError',
	'WindowStateError',
	'KeepScreenOnError',
	'UpdaterError',
] as const;

describe('tauri (barrel re-exports)', () => {
	beforeEach(() => {
		// setup.js's afterEach mockReset() wipes vi.fn() implementations.
		mockInvoke.mockResolvedValue(null);
		mockPlatform.mockReturnValue('windows');
	});

	it('re-exports every wrapped function', () => {
		for (const name of WRAPPED_FUNCTIONS) {
			expect(typeof (Tauri as Record<string, unknown>)[name], `export "${name}"`).toBe('function');
		}
	});

	it('re-exports every typed error class', () => {
		for (const name of ERROR_CLASSES) {
			const ctor = (Tauri as Record<string, unknown>)[name] as new (message: string) => Error;
			expect(typeof ctor, `export "${name}"`).toBe('function');
			expect(new ctor('msg')).toBeInstanceOf(Error);
		}
	});

	it('re-exports the BaseDirectory and StateFlags enums', () => {
		expect(Tauri.BaseDirectory).toBe(BaseDirectory);
		expect(Tauri.BaseDirectory.AppLocalData).toBe(15);
		expect(Tauri.StateFlags).toBe(StateFlags);
		expect(Tauri.StateFlags.ALL).toBe(63);
	});

	it('routes calls through the underlying wrappers (smoke: tauriInvoke)', async () => {
		mockInvoke.mockResolvedValueOnce('result');

		const result = await Tauri.tauriInvoke('some_cmd', { a: 1 });

		expect(result).toBe('result');
		expect(mockInvoke).toHaveBeenCalledWith('some_cmd', { a: 1 }, undefined);
	});

	it('routes calls through the underlying wrappers (smoke: eventEmit)', async () => {
		await Tauri.eventEmit('evt', { x: 1 });

		expect(mockEmit).toHaveBeenCalledWith('evt', { x: 1 });
	});

	it('routes calls through the underlying wrappers (smoke: osPlatform)', () => {
		expect(Tauri.osPlatform()).toBe('windows');
	});

	it('throws the re-exported typed errors on failure (smoke: tauriInvoke)', async () => {
		mockInvoke.mockRejectedValueOnce(new Error('boom'));

		await expect(Tauri.tauriInvoke('failing_cmd')).rejects.toBeInstanceOf(Tauri.CoreError);
	});
});
