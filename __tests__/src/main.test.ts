import { afterEach, describe, expect, it, vi } from 'vitest';

const mockedImports = [
  '../../src/instrument.js',
  'jquery',
  'jquery-ui',
  '@tauri-apps/api/core',
  '@tauri/log.ts',
  '@tauri/window-state.ts',
  '../../src/settings.ts',
  '../../src/game-entry.ts',
  '@ts/age-gate.ts',
  '@ts/err-message.ts',
  '@ts/responsive-screen.ts',
  '@ts/save-export.ts',
  '@ts/update-dialog.ts',
  '@ts/menu-tabs.ts',
  '@ts/font-loader.ts',
  '@ts/legacy-loader.ts',
  '@ts/legacy-resource-urls.ts',
  '@js/global.js',
  '@ts/resource-loader.ts',
  '@ts/sync-screen.ts',
  '@ts/sync-assets.ts',
];

function createStartupMocks(tauri = false) {
  const responsive = { enforceLandscape: vi.fn() };
  const mocks = {
    isTauri: vi.fn(() => tauri),
    logError: vi.fn().mockResolvedValue(undefined),
    logInfo: vi.fn().mockResolvedValue(undefined),
    StateFlags: { ALL: 63 },
    windowStateRestore: vi.fn().mockResolvedValue(undefined),
    windowStateSave: vi.fn().mockResolvedValue(undefined),
    setupSettings: vi.fn(),
    initAgeGate: vi.fn(),
    errMessage: vi.fn((error) => String(error)),
    getDefaultInstance: vi.fn(() => responsive),
    initSaveExport: vi.fn(),
    checkForUpdate: vi.fn().mockResolvedValue(undefined),
    initMenuTabs: vi.fn(),
    loadFonts: vi.fn().mockResolvedValue(undefined),
    loadLegacyScripts: vi.fn().mockResolvedValue(undefined),
    installLegacyResourceUrls: vi.fn().mockResolvedValue(undefined),
    hydrateResourceImages: vi.fn().mockResolvedValue(undefined),
    hydrateResourceCssVars: vi.fn().mockResolvedValue(undefined),
    showSyncScreen: vi.fn(),
    hideSyncScreen: vi.fn(),
    updateSyncProgress: vi.fn(),
    showSyncError: vi.fn(),
    syncAssets: vi.fn().mockResolvedValue(undefined),
    jquery: vi.fn(() => ({})),
  };

  vi.doMock('../../src/instrument.js', () => ({}));
  vi.doMock('jquery', () => ({ default: mocks.jquery }));
  vi.doMock('jquery-ui', () => ({}));
  vi.doMock('@tauri-apps/api/core', () => ({ isTauri: mocks.isTauri }));
  vi.doMock('@tauri/log.ts', () => ({ logError: mocks.logError, logInfo: mocks.logInfo }));
  vi.doMock('@tauri/window-state.ts', () => ({
    StateFlags: mocks.StateFlags,
    windowStateRestore: mocks.windowStateRestore,
    windowStateSave: mocks.windowStateSave,
  }));
  vi.doMock('../../src/settings.ts', () => ({ setupSettings: mocks.setupSettings }));
  vi.doMock('../../src/game-entry.ts', () => ({ setupGameEntry: vi.fn() }));
  vi.doMock('@ts/age-gate.ts', () => ({ initAgeGate: mocks.initAgeGate }));
  vi.doMock('@ts/err-message.ts', () => ({ errMessage: mocks.errMessage }));
  vi.doMock('@ts/responsive-screen.ts', () => ({ getDefaultInstance: mocks.getDefaultInstance }));
  vi.doMock('@ts/save-export.ts', () => ({ initSaveExport: mocks.initSaveExport }));
  vi.doMock('@ts/update-dialog.ts', () => ({ checkForUpdate: mocks.checkForUpdate }));
  vi.doMock('@ts/menu-tabs.ts', () => ({ initMenuTabs: mocks.initMenuTabs }));
  vi.doMock('@ts/font-loader.ts', () => ({ loadFonts: mocks.loadFonts }));
  vi.doMock('@js/global.js', () => ({}));
  vi.doMock('@ts/legacy-loader.ts', () => ({ loadLegacyScripts: mocks.loadLegacyScripts }));
  vi.doMock('@ts/legacy-resource-urls.ts', () => ({ installLegacyResourceUrls: mocks.installLegacyResourceUrls }));
  vi.doMock('@ts/resource-loader.ts', () => ({
    hydrateResourceImages: mocks.hydrateResourceImages,
    hydrateResourceCssVars: mocks.hydrateResourceCssVars,
  }));
  vi.doMock('@ts/sync-screen.ts', () => ({
    showSyncScreen: mocks.showSyncScreen,
    hideSyncScreen: mocks.hideSyncScreen,
    updateSyncProgress: mocks.updateSyncProgress,
    showSyncError: mocks.showSyncError,
  }));
  vi.doMock('@ts/sync-assets.ts', () => ({ syncAssets: mocks.syncAssets }));

  return { ...mocks, responsive };
}

async function importMain(tauri = false, configure = (_mocks: ReturnType<typeof createStartupMocks>) => {}) {
  vi.resetModules();
  const mocks = createStartupMocks(tauri);
  configure(mocks);
  const beforeUnload = vi.fn();
  vi.stubGlobal('addEventListener', beforeUnload);
  const module = await import('../../src/main.ts');
  return { ...mocks, beforeUnload, module };
}

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  for (const id of mockedImports) vi.doUnmock(id);
});

describe('src/main bootstrap', () => {
  it('initializes the web game and continues when optional startup steps fail', async () => {
    const { setupSettings, initAgeGate, windowStateRestore, responsive, loadFonts, hydrateResourceImages,
      hydrateResourceCssVars, initSaveExport, initMenuTabs, logInfo, checkForUpdate, beforeUnload, windowStateSave } =
      await importMain(false, (mocks) => {
        mocks.loadFonts.mockRejectedValueOnce(new Error('font load failed'));
        mocks.hydrateResourceImages.mockRejectedValueOnce(new Error('image hydration failed'));
        mocks.logInfo.mockRejectedValueOnce(new Error('logger failed'));
      });

    expect(setupSettings).toHaveBeenCalledOnce();
    expect(initAgeGate).toHaveBeenCalledOnce();
    expect(windowStateRestore).toHaveBeenCalledWith(63);
    expect(responsive.enforceLandscape).toHaveBeenCalledWith({ showWarning: true });
    expect(hydrateResourceCssVars).toHaveBeenCalledOnce();
    expect(initSaveExport).toHaveBeenCalledOnce();
    expect(initMenuTabs).toHaveBeenCalledOnce();
    expect(checkForUpdate).not.toHaveBeenCalled();
    expect(beforeUnload).toHaveBeenCalledWith('beforeunload', expect.any(Function));

    const onBeforeUnload = beforeUnload.mock.calls[0]![1];
    windowStateSave.mockRejectedValueOnce(new Error('window closing'));
    onBeforeUnload();
    await Promise.resolve();
    expect(windowStateSave).toHaveBeenCalledWith(63);
  });

  it('restores window state best-effort and completes web startup in order', async () => {
    const { windowStateRestore, logInfo, responsive, loadFonts, hydrateResourceImages,
      hydrateResourceCssVars, initSaveExport, initMenuTabs } = await importMain(false, (mocks) => {
        mocks.windowStateRestore.mockRejectedValueOnce(new Error('restore failed'));
      });

    expect(logInfo).toHaveBeenCalledWith(expect.stringContaining('windowStateRestore failed, continuing: restore failed'));
    expect(windowStateRestore.mock.invocationCallOrder[0]!).toBeLessThan(responsive.enforceLandscape.mock.invocationCallOrder[0]!);
    expect(loadFonts.mock.invocationCallOrder[0]!).toBeLessThan(hydrateResourceImages.mock.invocationCallOrder[0]!);
    expect(hydrateResourceImages.mock.invocationCallOrder[0]!).toBeLessThan(hydrateResourceCssVars.mock.invocationCallOrder[0]!);
    expect(hydrateResourceCssVars.mock.invocationCallOrder[0]!).toBeLessThan(initSaveExport.mock.invocationCallOrder[0]!);
    expect(initSaveExport.mock.invocationCallOrder[0]!).toBeLessThan(initMenuTabs.mock.invocationCallOrder[0]!);
  });

  it('syncs desktop assets, forwards progress handlers, then starts the game and checks updates', async () => {
    const { syncAssets, showSyncScreen, hideSyncScreen, updateSyncProgress, loadFonts,
      initSaveExport, initMenuTabs, checkForUpdate } = await importMain(true);

    expect(syncAssets).toHaveBeenCalledOnce();
    const handlers = syncAssets.mock.calls[0]![0];
    expect(handlers).toMatchObject({ onStart: showSyncScreen, onProgress: updateSyncProgress });
    handlers.onStart();
    handlers.onProgress({ bytesDownloaded: 8 });
    expect(showSyncScreen).toHaveBeenCalledOnce();
    expect(updateSyncProgress).toHaveBeenCalledWith({ bytesDownloaded: 8 });
    expect(hideSyncScreen).toHaveBeenCalledOnce();
    expect(loadFonts).toHaveBeenCalledOnce();
    expect(initSaveExport).toHaveBeenCalledOnce();
    expect(initMenuTabs).toHaveBeenCalledOnce();
    expect(checkForUpdate).toHaveBeenCalledOnce();
  });

  it('shows a retry action and reports desktop asset sync failures', async () => {
    const { syncAssets, showSyncScreen, showSyncError, logError, hideSyncScreen } = await importMain(true, (mocks) => {
      mocks.syncAssets.mockRejectedValueOnce(new Error('network down'));
    });

    expect(showSyncScreen).toHaveBeenCalledOnce();
    expect(showSyncError).toHaveBeenCalledWith(
      'Asset download failed. Check your connection and try again.',
      expect.any(Function),
    );
    expect(logError).toHaveBeenCalledWith('Asset sync failed: network down');
    expect(hideSyncScreen).not.toHaveBeenCalled();

    const retry = showSyncError.mock.calls[0]![1];
    retry();
    await vi.waitFor(() => expect(syncAssets).toHaveBeenCalledTimes(2));
    expect(hideSyncScreen).toHaveBeenCalledOnce();
  });

  it('reports a failed retry without rejecting the already-loaded game entry point', async () => {
    const initialError = new Error('network down');
    const { syncAssets, showSyncError, logError } = await importMain(true, (mocks) => {
      mocks.syncAssets.mockRejectedValueOnce(initialError).mockResolvedValueOnce(undefined);
      mocks.initSaveExport.mockImplementation(() => { throw new Error('startup failed'); });
    });

    const retry = showSyncError.mock.calls[0]![1];
    retry();
    await vi.waitFor(() => expect(logError).toHaveBeenCalledWith('Asset sync retry failed: startup failed'));
    expect(syncAssets).toHaveBeenCalledTimes(2);
  });

  it('logs and rethrows bootstrap failures', async () => {
    vi.resetModules();
    const mocks = createStartupMocks();
    mocks.getDefaultInstance.mockImplementation(() => { throw new Error('orientation failed'); });
    vi.stubGlobal('addEventListener', vi.fn());

    await expect(import('../../src/main.ts')).rejects.toThrow('orientation failed');
    expect(mocks.logError).toHaveBeenCalledWith('HatMP bootstrap failed: Error: orientation failed');
  });
});
