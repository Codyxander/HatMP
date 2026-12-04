// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOWNLOADS } from '../../website/site.js';
import {
  DEFAULT_APK_DIR,
  DEFAULT_BUNDLE_DIR,
  main,
  portalName,
  releaseTargets,
  renameRelease,
  selectBundle,
} from '../../scripts/release-rename.js';

const VERSION = '1.2.3';

// safePath() is relative to process.cwd(): each test runs inside its own temporary "repository".
const originalCwd = process.cwd();
/** @type {string} */
let repo;

/**
 * @param {string} dir
 * @param {string} name
 * @param {string} [content]
 */
function put(dir, name, content = name) {
  mkdirSync(join(repo, dir), { recursive: true });
  writeFileSync(join(repo, dir, name), content);
}

/** The five installers Tauri and Gradle name by themselves, each with a signature when it has one. */
function buildEverything() {
  put(`${DEFAULT_BUNDLE_DIR}/nsis`, `hatmp_${VERSION}_x64-setup.exe`, 'exe');
  put(`${DEFAULT_BUNDLE_DIR}/nsis`, `hatmp_${VERSION}_x64-setup.exe.sig`, 'sig-exe');
  put(`${DEFAULT_BUNDLE_DIR}/appimage`, `hatmp_${VERSION}_amd64.AppImage`, 'appimage');
  put(`${DEFAULT_BUNDLE_DIR}/appimage`, `hatmp_${VERSION}_amd64.AppImage.sig`, 'sig-appimage');
  put(`${DEFAULT_BUNDLE_DIR}/deb`, `hatmp_${VERSION}_amd64.deb`, 'deb');
  put(`${DEFAULT_BUNDLE_DIR}/rpm`, `hatmp-${VERSION}-1.x86_64.rpm`, 'rpm');
  put(DEFAULT_APK_DIR, 'app-universal-release.apk', 'apk');
}

/** @param {string} name */
const released = (name) => readFileSync(join(repo, 'release', name), 'utf8');

beforeEach(() => {
  repo = realpathSync(mkdtempSync(join(tmpdir(), 'hatmp-release-')));
  mkdirSync(join(repo, 'src-tauri'));
  writeFileSync(join(repo, 'src-tauri/tauri.conf.json'), JSON.stringify({ version: VERSION }));
  process.chdir(repo);
});

afterEach(() => {
  process.chdir(originalCwd);
  rmSync(repo, { recursive: true, force: true });
});

describe('portalName', () => {
  it('reads the names from the download portal, so the two cannot drift apart', () => {
    expect(portalName('.exe')).toBe(DOWNLOADS.windows[0]?.file);
    expect(portalName('.apk')).toBe(DOWNLOADS.android[0]?.file);
  });

  it('throws for an extension the portal does not link to', () => {
    expect(() => portalName('.dmg')).toThrow('no .dmg file');
  });
});

describe('releaseTargets', () => {
  it('covers every file the portal links to, exactly once', () => {
    const targets = releaseTargets().map(({ target }) => target);
    const linked = Object.values(DOWNLOADS).flat().map(({ file }) => file);
    expect([...targets].sort()).toEqual([...linked].sort());
  });
});

describe('selectBundle', () => {
  const exe = { suffix: '-setup.exe', versioned: true };

  it('keeps the bundle of the released version and ignores the older ones', () => {
    const names = ['hatmp_1.2.2_x64-setup.exe', 'hatmp_1.2.3_x64-setup.exe', 'notes.txt'];
    expect(selectBundle(names, exe, VERSION)).toBe('hatmp_1.2.3_x64-setup.exe');
  });

  it('ignores the signature next to the installer', () => {
    expect(selectBundle(['hatmp_1.2.3_x64-setup.exe.sig'], exe, VERSION)).toBeNull();
  });

  it('returns null when there is none', () => {
    expect(selectBundle(['notes.txt'], exe, VERSION)).toBeNull();
  });

  it('does not look for a version in the APK name, which has none', () => {
    expect(selectBundle(['app-universal-release.apk'], { suffix: '.apk', versioned: false }, VERSION)).toBe(
      'app-universal-release.apk',
    );
  });

  it('refuses to guess between two candidates', () => {
    const two = ['hatmp_1.2.3_amd64.deb', 'hatmp_1.2.3_arm64.deb'];
    expect(() => selectBundle(two, { suffix: '.deb', versioned: true }, VERSION)).toThrow('Several files');
  });
});

describe('renameRelease', () => {
  it('copies the five installers under the portal names', () => {
    buildEverything();
    const { copied, missing } = renameRelease({ version: VERSION });
    expect(missing).toEqual([]);
    expect(copied).toHaveLength(5);
    expect(released('HatMP-windows-x64-setup.exe')).toBe('exe');
    expect(released('HatMP-linux-x64.AppImage')).toBe('appimage');
    expect(released('HatMP-linux-x64.deb')).toBe('deb');
    expect(released('HatMP-linux-x64.rpm')).toBe('rpm');
    expect(released('HatMP-android-arm64.apk')).toBe('apk');
  });

  it('copies the signature of the installers that have one, under the same new name', () => {
    buildEverything();
    renameRelease({ version: VERSION });
    expect(released('HatMP-windows-x64-setup.exe.sig')).toBe('sig-exe');
    expect(released('HatMP-linux-x64.AppImage.sig')).toBe('sig-appimage');
    expect(existsSync(join(repo, 'release', 'HatMP-linux-x64.deb.sig'))).toBe(false);
  });

  it('leaves the original bundles where they are', () => {
    buildEverything();
    renameRelease({ version: VERSION });
    expect(existsSync(join(repo, DEFAULT_BUNDLE_DIR, 'nsis', `hatmp_${VERSION}_x64-setup.exe`))).toBe(true);
  });

  it('reports the platforms not built on this machine instead of failing', () => {
    put(`${DEFAULT_BUNDLE_DIR}/nsis`, `hatmp_${VERSION}_x64-setup.exe`, 'exe');
    const { copied, missing } = renameRelease({ version: VERSION });
    expect(copied.map(({ to }) => to)).toEqual(['HatMP-windows-x64-setup.exe']);
    expect(missing).toEqual([
      'HatMP-linux-x64.AppImage',
      'HatMP-linux-x64.deb',
      'HatMP-linux-x64.rpm',
      'HatMP-android-arm64.apk',
    ]);
  });

  it('skips the bundles of another version', () => {
    put(`${DEFAULT_BUNDLE_DIR}/nsis`, 'hatmp_0.0.1_x64-setup.exe');
    expect(renameRelease({ version: VERSION }).copied).toEqual([]);
  });

  it('refuses an output folder outside the working directory', () => {
    buildEverything();
    expect(() => renameRelease({ version: VERSION, outDir: '../elsewhere' })).toThrow(
      'Path outside the working directory',
    );
  });
});

describe('main', () => {
  it('reads the version from tauri.conf.json and logs each copy', () => {
    buildEverything();
    const log = vi.fn();
    main({ log });
    expect(log).toHaveBeenCalledWith(`hatmp_${VERSION}_x64-setup.exe  ->  HatMP-windows-x64-setup.exe (+ .sig)`);
    expect(log).toHaveBeenCalledWith(`hatmp_${VERSION}_amd64.deb  ->  HatMP-linux-x64.deb`);
  });

  it('fails when nothing was built', () => {
    expect(() => main({ log: vi.fn() })).toThrow(`No installer of version ${VERSION} found`);
  });
});
