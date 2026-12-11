/**
 * @file __tests__/setup.js
 * @description Vitest setup file for HatMP.
 * Provides global mocks for Tauri APIs (@tauri-apps packages), jQuery, and browser globals.
 * This file is automatically loaded by Vitest before all tests (see vitest.config.ts).
 *
 * The mocks are applied to @tauri-apps packages. When src/tauri/*.js modules import from
 * @tauri-apps, they will get these mocks, and their wrapper functions will work
 * correctly in a web environment (isTauri() returns false).
 */

import { beforeAll, afterAll, afterEach, vi } from 'vitest';

// ============================================================================
// Global browser environment setup
// ============================================================================

// Loosely typed view of the global scope: the mocks below add properties
// (`$`, `isTauri`, `navigator.wakeLock`) that the DOM typings do not declare.
const globalScope = /** @type {any} */ (globalThis);

// Ensure navigator has the properties we need
if (typeof globalScope.navigator === 'undefined') {
  globalScope.navigator = {};
}

// Ensure wakeLock API exists (used by tauri/keep-screen-on.js)
if (typeof globalScope.navigator.wakeLock === 'undefined') {
  globalScope.navigator.wakeLock = {
    request: vi.fn().mockResolvedValue({
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      release: vi.fn().mockResolvedValue(undefined),
    }),
  };
}

// Set a Windows userAgent for updater checks
if (typeof globalScope.navigator.userAgent === 'undefined' || !globalScope.navigator.userAgent.includes('Windows')) {
  Object.defineProperty(globalScope.navigator, 'userAgent', {
    value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    configurable: true,
    writable: true,
  });
}

// --- jQuery mock (used by tauri/dialog.js) ---
globalScope.$ = vi.fn(() => ({
  dialog: vi.fn(() => ({
    destroy: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  })),
}));

// ============================================================================
// Mock implementations for @tauri-apps packages
// These provide the underlying Tauri API mocks that src/tauri/*.js wraps
// ============================================================================

// --- @tauri-apps/api/core ---
const mockIsTauri = vi.fn().mockReturnValue(false);
const mockInvoke = vi.fn().mockResolvedValue(null); // Default: resolve to null
const mockConvertFileSrc = vi.fn().mockImplementation((filePath, protocol = 'asset') => {
  return `${protocol}://localhost${filePath}`;
});

// --- @tauri-apps/api/path ---
const mockJoin = vi.fn().mockImplementation((...parts) => parts.join('/'));
const mockAppLocalDataDir = vi.fn().mockResolvedValue('/mock/local/data/dir');

// --- @tauri-apps/plugin-fs ---
const mockReadTextFile = vi.fn().mockResolvedValue('');
const mockWriteTextFile = vi.fn().mockResolvedValue(undefined);
const mockWriteFile = vi.fn().mockResolvedValue(undefined);
const mockReadFile = vi.fn().mockResolvedValue(new Uint8Array());
const mockExists = vi.fn().mockResolvedValue(false);
const mockRemove = vi.fn().mockResolvedValue(undefined);
const mockMkdir = vi.fn().mockResolvedValue(undefined);
const mockReadDir = vi.fn().mockResolvedValue([]);

// Same members and numeric values as the real enum (@tauri-apps/api/path BaseDirectory).
const BaseDirectory = {
  Audio: 1,
  Cache: 2,
  Config: 3,
  Data: 4,
  LocalData: 5,
  Document: 6,
  Download: 7,
  Picture: 8,
  Public: 9,
  Video: 10,
  Resource: 11,
  Temp: 12,
  AppConfig: 13,
  AppData: 14,
  AppLocalData: 15,
  AppCache: 16,
  AppLog: 17,
  Desktop: 18,
  Executable: 19,
  Font: 20,
  Home: 21,
  Runtime: 22,
  Template: 23,
};

// --- @tauri-apps/plugin-dialog ---
const mockOpen = vi.fn().mockResolvedValue(null);
const mockSave = vi.fn().mockResolvedValue(null);
const mockMessage = vi.fn().mockResolvedValue(undefined);
const mockAsk = vi.fn().mockResolvedValue(false);
const mockConfirm = vi.fn().mockResolvedValue(false);

// --- @tauri-apps/plugin-store ---
class MockTauriStore {
  /** @param {string} path */
  constructor(path) {
    this.path = path;
    /** @type {Record<string, unknown>} */
    this.data = {};
  }
  /** @param {string} key */
  get(key) {
    return Promise.resolve(this.data[key] ?? null);
  }
  /**
   * @param {string} key
   * @param {unknown} value
   */
  set(key, value) {
    this.data[key] = value;
    return Promise.resolve();
  }
  /** @param {string} key */
  delete(key) {
    delete this.data[key];
    return Promise.resolve();
  }
  clear() {
    this.data = {};
    return Promise.resolve();
  }
  keys() {
    return Promise.resolve(Object.keys(this.data));
  }
  save() {
    return Promise.resolve();
  }
  /**
   * Static, like the real `Store.load(path)` that src/tauri/store.ts calls. Stores are shared per
   * path (as the real plugin does), so a value written by one `load` is read by the next.
   * @param {string} path
   */
  static load(path) {
    const existing = MockTauriStore.instances.get(path);
    if (existing) return Promise.resolve(existing);
    const created = new MockTauriStore(path);
    MockTauriStore.instances.set(path, created);
    return Promise.resolve(created);
  }
}
/** @type {Map<string, MockTauriStore>} */
MockTauriStore.instances = new Map();

// --- @tauri-apps/plugin-log ---
const mockTrace = vi.fn().mockResolvedValue(undefined);
const mockDebug = vi.fn().mockResolvedValue(undefined);
const mockInfo = vi.fn().mockResolvedValue(undefined);
const mockWarn = vi.fn().mockResolvedValue(undefined);
const mockError = vi.fn().mockResolvedValue(undefined);

// --- @tauri-apps/plugin-event ---
const mockListen = vi.fn().mockImplementation(() => {
  // Return an unlisten function
  return vi.fn();
});
const mockEmit = vi.fn().mockResolvedValue(undefined);

// --- @tauri-apps/plugin-http ---
const mockTauriFetch = vi.fn().mockImplementation(() =>
  Promise.resolve(
    new Response(JSON.stringify({ mock: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  )
);

// --- @tauri-apps/plugin-notification ---
const mockSendNotification = vi.fn();
const mockIsPermissionGranted = vi.fn().mockResolvedValue(true);
const mockRequestPermission = vi.fn().mockResolvedValue('granted');

// --- @tauri-apps/plugin-opener ---
const mockOpenUrl = vi.fn().mockImplementation((url) => {
  // In web mode, window.open is used (globalThis is the window under jsdom)
  if (typeof globalThis.open === 'function') {
    const win = globalThis.open(url, '_blank', 'noopener,noreferrer');
    if (!win) return Promise.reject(new Error('window.open was blocked'));
  }
  return Promise.resolve();
});
const mockOpenPath = vi.fn().mockResolvedValue(undefined);
const mockRevealItemInDir = vi.fn().mockResolvedValue(undefined);

// --- @tauri-apps/plugin-os ---
const mockPlatform = vi.fn().mockReturnValue('windows');
const mockVersion = vi.fn().mockReturnValue('10.0.0');
const mockArch = vi.fn().mockReturnValue('x86_64');

// --- @tauri-apps/plugin-process ---
const mockExit = vi.fn().mockResolvedValue(undefined);
const mockRelaunch = vi.fn().mockResolvedValue(undefined);

// --- @tauri-apps/plugin-window-state ---
const StateFlags = {
  NONE: 0,
  SIZE: 1,
  POSITION: 2,
  MAXIMIZED: 4,
  FULLSCREEN: 8,
  VISIBLE: 16,
  DECORATIONS: 32,
  ALL: 63,
};

const mockRestoreStateCurrent = vi.fn().mockResolvedValue(undefined);
const mockSaveWindowState = vi.fn().mockResolvedValue(undefined);

// ============================================================================
// Vi mocks for @tauri-apps packages
// These are hoisted by Vitest before any module imports them
// ============================================================================

// @tauri-apps/api/core
vi.mock('@tauri-apps/api/core', () => ({
  invoke: mockInvoke,
  convertFileSrc: mockConvertFileSrc,
  isTauri: mockIsTauri,
}));

// @tauri-apps/api/path
vi.mock('@tauri-apps/api/path', () => ({
  join: mockJoin,
  appLocalDataDir: mockAppLocalDataDir,
}));

// @tauri-apps/api/event
vi.mock('@tauri-apps/api/event', () => ({
  listen: mockListen,
  emit: mockEmit,
}));

// @tauri-apps/plugin-fs
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: mockReadTextFile,
  writeTextFile: mockWriteTextFile,
  writeFile: mockWriteFile,
  readFile: mockReadFile,
  exists: mockExists,
  remove: mockRemove,
  mkdir: mockMkdir,
  readDir: mockReadDir,
  BaseDirectory,
}));

// @tauri-apps/plugin-dialog
vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: mockOpen,
  save: mockSave,
  message: mockMessage,
  ask: mockAsk,
  confirm: mockConfirm,
}));

// @tauri-apps/plugin-store
vi.mock('@tauri-apps/plugin-store', () => ({
  Store: MockTauriStore,
}));

// @tauri-apps/plugin-log
vi.mock('@tauri-apps/plugin-log', () => ({
  trace: mockTrace,
  debug: mockDebug,
  info: mockInfo,
  warn: mockWarn,
  error: mockError,
}));

// @tauri-apps/plugin-event
vi.mock('@tauri-apps/plugin-event', () => ({
  listen: mockListen,
  emit: mockEmit,
}));

// @tauri-apps/plugin-http
vi.mock('@tauri-apps/plugin-http', () => ({
  fetch: mockTauriFetch,
}));

// @tauri-apps/plugin-notification
vi.mock('@tauri-apps/plugin-notification', () => ({
  sendNotification: mockSendNotification,
  isPermissionGranted: mockIsPermissionGranted,
  requestPermission: mockRequestPermission,
}));

// @tauri-apps/plugin-opener
vi.mock('@tauri-apps/plugin-opener', () => ({
  openUrl: mockOpenUrl,
  openPath: mockOpenPath,
  revealItemInDir: mockRevealItemInDir,
}));

// @tauri-apps/plugin-os
vi.mock('@tauri-apps/plugin-os', () => ({
  platform: mockPlatform,
  version: mockVersion,
  arch: mockArch,
}));

// @tauri-apps/plugin-process
vi.mock('@tauri-apps/plugin-process', () => ({
  exit: mockExit,
  relaunch: mockRelaunch,
}));

// @tauri-apps/plugin-window-state
vi.mock('@tauri-apps/plugin-window-state', () => ({
  restoreStateCurrent: mockRestoreStateCurrent,
  saveWindowState: mockSaveWindowState,
  StateFlags,
}));

// tauri-plugin-sentry-api (real API surface used by src/instrument.js)
vi.mock('tauri-plugin-sentry-api', () => ({
  defaultOptions: {},
  makeRendererTransport: vi.fn(),
  sendBreadcrumbToRust: vi.fn(),
  init: vi.fn(),
  captureError: vi.fn(),
  captureMessage: vi.fn(),
}));

// jQuery: the real library when a DOM exists (jsdom), so game modules get the
// full API. Without a DOM (node-environment tests) real jQuery throws at
// import, so keep the limited globalScope.$ mock there.
vi.mock('jquery', async () => {
  if (typeof document !== 'undefined') {
    const actual = await vi.importActual('jquery');
    return { default: actual.default ?? actual };
  }
  return { default: globalScope.$ };
});

// ============================================================================
// Global isTauri for convenience
// ============================================================================

globalScope.isTauri = mockIsTauri;

// ============================================================================
// Reset handlers
// ============================================================================

function resetTauriMocks() {
  mockIsTauri.mockReset();
  mockInvoke.mockReset();
  mockConvertFileSrc.mockReset();

  mockJoin.mockReset();
  mockAppLocalDataDir.mockReset();

  mockReadTextFile.mockReset();
  mockWriteTextFile.mockReset();
  mockWriteFile.mockReset();
  mockReadFile.mockReset();
  mockExists.mockReset();
  mockRemove.mockReset();
  mockMkdir.mockReset();
  mockReadDir.mockReset();

  mockOpen.mockReset();
  mockSave.mockReset();
  mockMessage.mockReset();
  mockAsk.mockReset();
  mockConfirm.mockReset();

  mockTrace.mockReset();
  mockDebug.mockReset();
  mockInfo.mockReset();
  mockWarn.mockReset();
  mockError.mockReset();

  mockListen.mockReset();
  mockEmit.mockReset();

  mockTauriFetch.mockReset();

  mockSendNotification.mockReset();
  mockIsPermissionGranted.mockReset();
  mockRequestPermission.mockReset();

  mockOpenUrl.mockReset();
  mockOpenPath.mockReset();
  mockRevealItemInDir.mockReset();

  mockPlatform.mockReset();
  mockVersion.mockReset();
  mockArch.mockReset();

  mockExit.mockReset();
  mockRelaunch.mockReset();

  mockRestoreStateCurrent.mockReset();
  mockSaveWindowState.mockReset();

  MockTauriStore.instances.clear();

  globalScope.$.mockReset();

  if (typeof globalScope.localStorage !== 'undefined') {
    globalScope.localStorage.clear();
  }
}

// ============================================================================
// Vitest hooks
// ============================================================================

beforeAll(() => {
  // Mocks are already configured above
});

afterEach(() => {
  resetTauriMocks();
  vi.clearAllMocks();
});

afterAll(() => {
  vi.restoreAllMocks();
});

// ============================================================================
// Export mocks for use in tests
// ============================================================================

export {
  // Core
  mockIsTauri,
  mockInvoke,
  mockConvertFileSrc,

  // Path
  mockJoin,
  mockAppLocalDataDir,

  // FS
  mockReadTextFile,
  mockWriteTextFile,
  mockWriteFile,
  mockReadFile,
  mockExists,
  mockRemove,
  mockMkdir,
  mockReadDir,
  BaseDirectory,

  // Dialog
  mockOpen,
  mockSave,
  mockMessage,
  mockAsk,
  mockConfirm,

  // Store
  MockTauriStore,

  // Log
  mockTrace,
  mockDebug,
  mockInfo,
  mockWarn,
  mockError,

  // Event
  mockListen,
  mockEmit,

  // HTTP
  mockTauriFetch,

  // Notification
  mockSendNotification,
  mockIsPermissionGranted,
  mockRequestPermission,

  // Opener
  mockOpenUrl,
  mockOpenPath,
  mockRevealItemInDir,

  // OS
  mockPlatform,
  mockVersion,
  mockArch,

  // Process
  mockExit,
  mockRelaunch,

  // Window State
  StateFlags,
  mockRestoreStateCurrent,
  mockSaveWindowState,

  // Utility
  resetTauriMocks,
};
