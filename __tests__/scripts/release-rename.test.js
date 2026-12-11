// @ts-nocheck -- plain-JS Vitest tests: mocks and Node interop are exercised at runtime, not by checkJs.
// @vitest-environment node
// Unit tests for scripts/release-rename.js.
//
// node:fs is mocked (existsSync / readdirSync / copyFileSync / mkdirSync /
// readFileSync), while realpathSync — used by safePath from updater-manifest.js —
// is replaced with a plain resolve() so the safe-path checks still run for real.
// The download portal names come from the real website/site.js DOWNLOADS.

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { join, resolve } from 'node:path';

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    existsSync: vi.fn(() => false),
    readdirSync: vi.fn(() => []),
    copyFileSync: vi.fn(),
    mkdirSync: vi.fn(),
    readFileSync: vi.fn(() => ''),
    realpathSync: vi.fn((p) => resolve(p)),
    default: actual,
  };
});

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { main, portalName, releaseTargets, renameRelease, selectBundle } from '../../scripts/release-rename.js';

const cwd = process.cwd();
const out = resolve(cwd, 'release');
const bundleDir = 'src-tauri/target/release/bundle';
const apkDir = 'src-tauri/gen/android/app/build/outputs/apk/universal/release';

const VERSION = '0.2.0';

/** Fake directory listings for every bundle folder of a full release. */
function fullListing() {
  return (dir) => {
    if (dir.endsWith('nsis')) return ['hatmp_0.1.0_x64-setup.exe', `hatmp_${VERSION}_x64-setup.exe`];
    if (dir.endsWith('appimage')) return [`hatmp_${VERSION}_amd64.AppImage`];
    if (dir.endsWith('deb')) return [`hatmp_${VERSION}_amd64.deb`];
    if (dir.endsWith('rpm')) return [`hatmp_${VERSION}_x86_64.rpm`];
    if (dir.endsWith('release')) return ['app-universal-release.apk'];
    return [];
  };
}

beforeEach(() => {
  existsSync.mockReturnValue(false);
  readdirSync.mockReturnValue([]);
  readFileSync.mockReturnValue('');
});

describe('portalName', () => {
  it('returns the fixed asset name of the portal for each platform', () => {
    expect(portalName('.exe')).toBe('HatMP-windows-x64-setup.exe');
    expect(portalName('.apk')).toBe('HatMP-android-arm64.apk');
    expect(portalName('.AppImage')).toBe('HatMP-linux-x64.AppImage');
    expect(portalName('.deb')).toBe('HatMP-linux-x64.deb');
    expect(portalName('.rpm')).toBe('HatMP-linux-x64.rpm');
  });

  it('throws when the portal has no link with that extension', () => {
    expect(() => portalName('.dmg')).toThrow('The download portal has no .dmg file');
  });
});

describe('releaseTargets', () => {
  it('defines one versioned target per desktop bundle format and the unversioned apk', () => {
    const targets = releaseTargets();
    expect(targets).toHaveLength(5);
    expect(targets.map((t) => t.suffix)).toEqual(['-setup.exe', '.AppImage', '.deb', '.rpm', '.apk']);
    expect(targets.map((t) => t.versioned)).toEqual([true, true, true, true, false]);
    expect(targets[0].target).toBe('HatMP-windows-x64-setup.exe');
    expect(targets[4].target).toBe('HatMP-android-arm64.apk');
  });

  it('accepts custom bundle and apk directories', () => {
    const targets = releaseTargets({ bundleDir: 'custom/bundle', apkDir: 'custom/apk' });
    expect(targets[0].dir).toBe('custom/bundle/nsis');
    expect(targets[4].dir).toBe('custom/apk');
  });
});

describe('selectBundle', () => {
  const target = { suffix: '-setup.exe', versioned: true };

  it('picks the file carrying the released version', () => {
    expect(selectBundle(['hatmp_0.1.0_x64-setup.exe', `hatmp_${VERSION}_x64-setup.exe`], target, VERSION)).toBe(
      `hatmp_${VERSION}_x64-setup.exe`
    );
  });

  it('returns null when no file matches', () => {
    expect(selectBundle(['hatmp_0.1.0_x64-setup.exe'], target, VERSION)).toBeNull();
    expect(selectBundle([], target, VERSION)).toBeNull();
  });

  it('throws when several files match', () => {
    const names = [`hatmp_${VERSION}_x64-setup.exe`, `hatmp_${VERSION}_arm64-setup.exe`];
    expect(() => selectBundle(names, target, VERSION)).toThrow(`Several files for -setup.exe (${VERSION})`);
  });

  it('ignores the version for an unversioned target like the apk', () => {
    const apk = { suffix: '.apk', versioned: false };
    expect(selectBundle(['app-universal-release.apk'], apk, '9.9.9')).toBe('app-universal-release.apk');
  });
});

describe('renameRelease', () => {
  it('copies every bundle found, plus its .sig, to the output directory', () => {
    existsSync.mockReturnValue(true);
    readdirSync.mockImplementation(fullListing());

    const result = renameRelease({ version: VERSION });

    expect(result.missing).toEqual([]);
    expect(result.copied).toHaveLength(5);
    expect(result.copied.every((c) => c.signed)).toBe(true);
    // Windows installer: versioned source name, fixed destination name.
    expect(copyFileSync).toHaveBeenCalledWith(
      join(resolve(cwd, `${bundleDir}/nsis`), `hatmp_${VERSION}_x64-setup.exe`),
      join(out, 'HatMP-windows-x64-setup.exe')
    );
    // APK: generic Gradle name, copied as is.
    expect(copyFileSync).toHaveBeenCalledWith(
      join(resolve(cwd, apkDir), 'app-universal-release.apk'),
      join(out, 'HatMP-android-arm64.apk')
    );
    // One .sig copy per installer (5 installers + 5 signatures).
    expect(copyFileSync).toHaveBeenCalledTimes(10);
    expect(copyFileSync).toHaveBeenCalledWith(
      join(resolve(cwd, `${bundleDir}/nsis`), `hatmp_${VERSION}_x64-setup.exe.sig`),
      join(out, 'HatMP-windows-x64-setup.exe.sig')
    );
  });

  it('creates the output directory', () => {
    existsSync.mockReturnValue(true);
    readdirSync.mockImplementation(fullListing());

    renameRelease({ version: VERSION });

    expect(mkdirSync).toHaveBeenCalledWith(out, { recursive: true });
  });

  it('reports the bundles that were not built on this machine', () => {
    existsSync.mockImplementation((path) => !String(path).includes('appimage') && !String(path).endsWith('.sig'));
    readdirSync.mockImplementation(fullListing());

    const result = renameRelease({ version: VERSION });

    expect(result.missing).toEqual(['HatMP-linux-x64.AppImage']);
    expect(result.copied).toHaveLength(4);
  });

  it('copies without a .sig when the installer is unsigned', () => {
    existsSync.mockImplementation((path) => !String(path).endsWith('.sig'));
    readdirSync.mockImplementation(fullListing());

    const result = renameRelease({ version: VERSION });

    expect(result.copied.every((c) => !c.signed)).toBe(true);
    expect(copyFileSync).toHaveBeenCalledTimes(5);
  });

  it('ignores files of older versions in the bundle folders', () => {
    existsSync.mockReturnValue(true);
    readdirSync.mockImplementation((dir) => {
      if (dir.endsWith('nsis')) return ['hatmp_0.1.0_x64-setup.exe', 'hatmp_0.1.1_x64-setup.exe'];
      return fullListing()(dir);
    });

    const result = renameRelease({ version: VERSION });

    expect(result.missing).toContain('HatMP-windows-x64-setup.exe');
    expect(result.copied).toHaveLength(4);
  });

  it('reports everything as missing when no bundle folder exists', () => {
    const result = renameRelease({ version: VERSION });

    expect(result.copied).toEqual([]);
    expect(result.missing).toHaveLength(5);
    expect(mkdirSync).not.toHaveBeenCalled();
  });
});

describe('main', () => {
  it('reads the version from tauri.conf.json and logs the copies', () => {
    existsSync.mockReturnValue(true);
    readdirSync.mockImplementation(fullListing());
    readFileSync.mockImplementation(
      (path) => (String(path).endsWith('tauri.conf.json') ? JSON.stringify({ version: VERSION }) : '')
    );
    const log = vi.fn();

    const result = main({ log });

    expect(result.copied).toHaveLength(5);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining(`hatmp_${VERSION}_x64-setup.exe  ->  HatMP-windows-x64-setup.exe (+ .sig)`)
    );
    expect(readFileSync).toHaveBeenCalledWith(resolve(cwd, 'src-tauri/tauri.conf.json'), 'utf8');
  });

  it('accepts a custom config path and passes options to renameRelease', () => {
    existsSync.mockReturnValue(true);
    readdirSync.mockImplementation(fullListing());
    readFileSync.mockImplementation(
      (path) => (String(path).endsWith('my.conf.json') ? JSON.stringify({ version: VERSION }) : '')
    );
    const log = vi.fn();

    main({ confPath: 'my.conf.json', log, options: { outDir: 'custom-out' } });

    expect(readFileSync).toHaveBeenCalledWith(resolve(cwd, 'my.conf.json'), 'utf8');
    expect(copyFileSync).toHaveBeenCalledWith(expect.anything(), join(resolve(cwd, 'custom-out'), 'HatMP-windows-x64-setup.exe'));
  });

  it('logs the installers that were not found', () => {
    readFileSync.mockImplementation(
      (path) => (String(path).endsWith('tauri.conf.json') ? JSON.stringify({ version: VERSION }) : '')
    );
    existsSync.mockReturnValue(true);
    readdirSync.mockImplementation((dir) => (dir.endsWith('nsis') ? fullListing()(dir) : []));
    const log = vi.fn();

    main({ log });

    expect(log).toHaveBeenCalledWith('not found, skipped: HatMP-android-arm64.apk');
    expect(log).toHaveBeenCalledWith('not found, skipped: HatMP-linux-x64.deb');
  });

  it('throws when no installer at all was found', () => {
    readFileSync.mockImplementation(
      (path) => (String(path).endsWith('tauri.conf.json') ? JSON.stringify({ version: VERSION }) : '')
    );
    const log = vi.fn();

    expect(() => main({ log })).toThrow(`No installer of version ${VERSION} found: build the app first`);
  });
});
