// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri
 * @description Barrel re-export of all Tauri plugin wrappers.
 *
 * Import everything from `@tauri` rather than from `@tauri-apps/*` directly.
 * This keeps business logic decoupled from the Tauri runtime and ensures all
 * calls are intercepted by the global mocks in tests.
 *
 * Available modules:
 * - `core`  — `tauriInvoke`, `tauriConvertFileSrc`
 * - `path`  — `pathJoin`, `pathAppLocalDataDir`
 * - `event` — `eventListen`, `eventEmit`
 * - `log`   — `logTrace`, `logDebug`, `logInfo`, `logWarn`, `logError`
 * - `store` — `storeGet`, `storeSet`, `storeDelete`, `storeClear`, `storeKeys`
 * - `dialog` — `dialogOpen`, `dialogSave`, `dialogMessage`, `dialogAsk`, `dialogConfirm`
 * - `fs`    — `fsReadText`, `fsWriteText`, `fsWriteFile`, `fsExists`, `fsRemove`, `fsMkdir`, `fsReadDir`, `BaseDirectory`
 * - `http`  — `httpFetch`
 * - `notification` — `notificationSend`, `notificationIsPermissionGranted`, `notificationRequestPermission`
 * - `opener` — `openerOpenUrl`, `openerOpenPath`, `openerRevealItemInDir`
 * - `os`    — `osPlatform`, `osVersion`, `osArch`
 * - `process` — `processExit`, `processRelaunch`
 * - `window-state` — `windowStateRestore`, `windowStateSave`, `StateFlags`
 * - `keep-screen-on` — `keepScreenOn`, `keepScreenOff`
 * - `asset-sync` — `downloadAndExtractPack`, `availableDiskSpace`
 * - `updater` — `updaterCheck`, `updaterDownloadAndInstall`, `updaterClose`
 *
 * @example
 * import { tauriInvoke, storeGet, logInfo } from '@tauri'
 */
export * from './core.ts';
export * from './asset-sync.ts';
export * from './path.ts';
export * from './event.ts';
export * from './log.ts';
export * from './store.ts';
export * from './dialog.ts';
export * from './fs.ts';
export * from './http.ts';
export * from './notification.ts';
export * from './opener.ts';
export * from './os.ts';
export * from './process.ts';
export * from './window-state.ts';
export * from './keep-screen-on.ts';
export * from './updater.ts';
