import './instrument.js';

// jquery-ui and the legacy engine (src/legacy) read jQuery from the global scope, and nothing
// else puts it there: expose it before jquery-ui is evaluated.
const { default: jquery } = await import('jquery');
Object.assign(globalThis, { jQuery: jquery, $: jquery });
await import('jquery-ui');
import 'jquery-ui/themes/base/all.css';

import '@scss/a11y.scss';
import '@scss/global.scss';
import '@scss/char.scss';
import '@scss/room-layout.scss';
import '@scss/room-ui.scss';
import '@scss/age-gate.scss';
import '@scss/update-dialog.scss';
import '@scss/save-screen.scss';
import '@scss/settings.scss';
import '@scss/device-overrides.scss';

// The `g` game object (modernized src/legacy/global.js). It puts `g` on the global scope, where the
// other legacy scripts read it, and it is evaluated before any of them is loaded.
import '@js/global.js';

import { isTauri } from '@tauri-apps/api/core';
import { logError, logInfo } from '@tauri/log.ts';
import { StateFlags, windowStateRestore, windowStateSave } from '@tauri/window-state.ts';

import { setupSettings } from './settings.ts';
import { setupGameEntry } from './game-entry.ts';

import { initAgeGate } from '@ts/age-gate.ts';
import { errMessage } from '@ts/err-message.ts';
import { getDefaultInstance } from '@ts/responsive-screen.ts';
import { initSaveExport } from '@ts/save-export.ts';
import { checkForUpdate } from '@ts/update-dialog.ts';
import { initMenuTabs } from '@ts/menu-tabs.ts';
import { loadFonts } from '@ts/font-loader.ts';
import { loadLegacyScripts } from '@ts/legacy-loader.ts';
import { installLegacyResourceUrls } from '@ts/legacy-resource-urls.ts';
import { hydrateResourceImages, hydrateResourceCssVars } from '@ts/resource-loader.ts';
import { showSyncScreen, hideSyncScreen, updateSyncProgress, showSyncError } from '@ts/sync-screen.ts';

setupSettings();
initAgeGate();

// jQuery is already global at this point, which is all the legacy engine needs at load time.
// Awaited so that the game entry never runs before `g`, `gv`, `room1`, ... exist.
await loadLegacyScripts();

const CURSOR_RESOURCES: Record<string, { path: string; suffix?: string }> = {
  '--cursor-lips': { path: 'images/general/manLips.png', suffix: ', auto' },
  '--cursor-tongue': { path: 'images/general/t.png', suffix: ', auto' },
  '--cursor-hand': { path: 'images/general/h.png', suffix: ', auto' },
  '--cursor-grab': { path: 'images/general/grab.png', suffix: ', auto' },
  '--cursor-vib': { path: 'images/general/vib.png', suffix: ', auto' },
  '--cursor-dick': { path: 'images/general/dick.png', suffix: ', auto' },
  '--cursor-brush': { path: 'images/general/brush.png', suffix: ', auto' },
  '--bg-phone-basic': { path: 'images/phone/phone_basic.png' },
};

/**
 * "outer <- inner" messages of an error and its causes: the wrappers of src/tauri/ keep the Tauri
 * error (network, signature, ...) as the `cause` of their own.
 */
function formatErrorChain(err: unknown): string {
  const messages = (e: unknown): string[] => (e instanceof Error ? [e.message, ...messages(e.cause)] : []);
  const parts = messages(err);
  return parts.length ? parts.join(' <- ') : errMessage(err);
}

/** Logging must never get in the way of the game: a failing logger is ignored. */
async function logQuietly(log: (message: string) => Promise<void>, message: string): Promise<void> {
  try {
    await log(message);
  } catch {
    /* ignore logging failures */
  }
}

/** Runs a step that is nice to have: when it fails, the game goes on without it. */
async function ignoreFailure(step: () => Promise<unknown>): Promise<void> {
  try {
    await step();
  } catch {
    /* ignore */
  }
}

async function completeBootstrap(): Promise<void> {
  await ignoreFailure(installLegacyResourceUrls);
  await ignoreFailure(loadFonts);
  await ignoreFailure(() => hydrateResourceImages());
  await ignoreFailure(() => hydrateResourceCssVars(CURSOR_RESOURCES));
  initSaveExport();
  initMenuTabs();
  setupGameEntry();
  await logQuietly(logInfo, 'HatMP initialized');
}

async function retryAssetSync(): Promise<void> {
  try {
    await runAssetSync();
  } catch (err) {
    await logQuietly(logError, `Asset sync retry failed: ${formatErrorChain(err)}`);
  }
}

async function runAssetSync(): Promise<void> {
  try {
    const { syncAssets } = await import('@ts/sync-assets.ts');
    await syncAssets({
      onStart: showSyncScreen,
      onProgress: updateSyncProgress,
    });
  } catch (err) {
    showSyncScreen();
    showSyncError('Asset download failed. Check your connection and try again.', () => {
      void retryAssetSync();
    });
    await logQuietly(logError, `Asset sync failed: ${formatErrorChain(err)}`);
    return;
  }

  hideSyncScreen();
  // Deliberately outside the try above: completeBootstrap has nothing to do
  // with downloading, so a failure in it must not be reported as "check your
  // connection" and offered a Retry-the-download button. It propagates to the
  // bootstrap-level handler instead.
  await completeBootstrap();

  // Age confirmed, assets in place, game started: now offer a newer version, if any. Not awaited:
  // the check runs in the background and never delays nor blocks the game (desktop builds only,
  // checkForUpdate does nothing elsewhere).
  void checkForUpdate();
}

async function bootstrap(): Promise<void> {
  try {
    await windowStateRestore(StateFlags.ALL);
  } catch (err) {
    await logQuietly(logInfo, `windowStateRestore failed, continuing: ${formatErrorChain(err)}`);
  }

  // A failure is ignored: the window is closing anyway.
  globalThis.addEventListener('beforeunload', () => {
    void ignoreFailure(() => windowStateSave(StateFlags.ALL));
  });

  const responsive = getDefaultInstance();
  responsive.enforceLandscape({ showWarning: true });

  if (isTauri()) {
    await runAssetSync();
  } else {
    // No packs to download/extract on web at all: assets are loose files
    // served directly from the CDN via `/web-assets/` (see
    // `resource-loader.ts`'s `resourceUrl`), so the entire pack-sync
    // concept doesn't apply here, not just its implementation.
    await completeBootstrap();
  }
}

try {
  await bootstrap();
} catch (err) {
  await logQuietly(logError, `HatMP bootstrap failed: ${errMessage(err)}`);
  throw err;
}
