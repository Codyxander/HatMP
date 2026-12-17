// @vitest-environment node
// @ts-nocheck -- plain-JS Vitest tests: mocks and Node interop are exercised at runtime, not by checkJs.
// Unit tests for scripts/updater-manifest.js.
//
// node:fs is mocked (realpathSync / readFileSync / writeFileSync) with
// realpathSync replaced by a plain resolve(), so safePath's containment checks
// run for real against the actual working directory. node:util's parseArgs is
// left real.

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { resolve, sep } from 'node:path';

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    realpathSync: vi.fn(),
    readFileSync: vi.fn(),
    writeFileSync: vi.fn(),
    default: actual,
  };
});

import { realpathSync, readFileSync, writeFileSync } from 'node:fs';
import { USAGE, buildManifest, generateManifest, main, parseCliArgs, releaseBaseUrl, safePath } from '../../scripts/updater-manifest.js';

const cwd = process.cwd();
const ENDPOINT = 'https://github.com/Codyxander/HatMP/releases/latest/download/latest.json';
const RELEASE_BASE = 'https://github.com/Codyxander/HatMP/releases/download/v1.2.3';

/** A realpathSync that resolves everything, except paths listed as missing. */
function realpathResolvesExcept(missingPaths = []) {
  realpathSync.mockImplementation((p) => {
    const path = resolve(p);
    if (missingPaths.some((m) => resolve(cwd, m) === path)) {
      const error = new Error(`ENOENT: ${path}`);
      error.code = 'ENOENT';
      throw error;
    }
    return path;
  });
}

beforeEach(() => {
  realpathResolvesExcept();
});

describe('safePath', () => {
  it('canonicalizes a relative path inside the working directory', () => {
    expect(safePath('release/latest.json')).toBe(resolve(cwd, 'release/latest.json'));
  });

  it('accepts the working directory itself', () => {
    expect(safePath('.')).toBe(cwd);
  });

  it('resolves the parent of a file that does not exist yet', () => {
    realpathResolvesExcept(['out/latest.json']);
    expect(safePath('out/latest.json')).toBe(resolve(cwd, 'out/latest.json'));
  });

  it('rejects a traversal outside the working directory', () => {
    expect(() => safePath('../../evil.json')).toThrow('Path outside the working directory : ../../evil.json');
  });

  it('rejects an absolute path outside the working directory', () => {
    const outside = resolve(cwd, '..') + sep + 'other.json';
    expect(() => safePath(outside)).toThrow('Path outside the working directory');
  });

  it('rethrows errors that are not ENOENT', () => {
    realpathSync.mockImplementation(() => {
      const error = new Error('EACCES: permission denied');
      error.code = 'EACCES';
      throw error;
    });
    expect(() => safePath('anything')).toThrow('EACCES');
  });
});

describe('parseCliArgs', () => {
  it('parses a full command line', () => {
    expect(parseCliArgs(['--platform', 'linux-x86_64', '--file', 'a.AppImage', '--out', 'latest.json'])).toEqual({
      platform: 'linux-x86_64',
      file: 'a.AppImage',
      out: 'latest.json',
      notes: '',
      merge: [],
    });
  });

  it('defaults notes and accepts repeated --merge options', () => {
    const options = parseCliArgs([
      '--platform', 'win',
      '--file', 'a.exe',
      '--out', 'latest.json',
      '--notes', 'Fixes',
      '--merge', 'linux-latest.json',
      '--merge', 'windows-latest.json',
    ]);
    expect(options.notes).toBe('Fixes');
    expect(options.merge).toEqual(['linux-latest.json', 'windows-latest.json']);
  });

  it('throws the usage message when --platform is missing', () => {
    expect(() => parseCliArgs(['--file', 'a.exe', '--out', 'latest.json'])).toThrow(USAGE);
  });

  it('throws the usage message when --file is missing', () => {
    expect(() => parseCliArgs(['--platform', 'win', '--out', 'latest.json'])).toThrow(USAGE);
  });

  it('throws the usage message when --out is missing', () => {
    expect(() => parseCliArgs(['--platform', 'win', '--file', 'a.exe'])).toThrow(USAGE);
  });

  it('throws on an unknown option', () => {
    expect(() => parseCliArgs(['--platform', 'win', '--file', 'a.exe', '--out', 'o', '--bogus'])).toThrow();
  });
});

describe('releaseBaseUrl', () => {
  it('derives the assets base of this version from the updater endpoint', () => {
    expect(releaseBaseUrl(ENDPOINT, '1.2.3')).toBe(RELEASE_BASE);
  });

  it('throws on an endpoint it does not recognize', () => {
    expect(() => releaseBaseUrl('https://example.com/updates.json', '1.2.3')).toThrow(
      'Unexpected updater endpoint : https://example.com/updates.json'
    );
  });
});

describe('buildManifest', () => {
  it('sorts the platforms by key for a stable file', () => {
    const manifest = buildManifest({
      version: '1.2.3',
      notes: 'n',
      platforms: {
        'windows-x86_64': { signature: 'W', url: 'u-w' },
        'linux-x86_64': { signature: 'L', url: 'u-l' },
      },
    });
    expect(Object.keys(manifest.platforms)).toEqual(['linux-x86_64', 'windows-x86_64']);
  });

  it('formats pub_date as an ISO string without milliseconds', () => {
    const manifest = buildManifest({
      version: '1.2.3',
      notes: 'n',
      platforms: {},
      now: new Date('2026-01-02T03:04:05.678Z'),
    });
    expect(manifest.pub_date).toBe('2026-01-02T03:04:05Z');
  });
});

describe('generateManifest', () => {
  const CONF = JSON.stringify({
    version: '1.2.3',
    plugins: { updater: { endpoints: [ENDPOINT] } },
  });
  const FILE = 'release/HatMP-linux-x64.AppImage';

  function setup({ outManifest, mergeManifest } = {}) {
    readFileSync.mockImplementation((p) => {
      const path = String(p);
      if (path.endsWith('tauri.conf.json')) return CONF;
      if (path.replaceAll('\\', '/').endsWith('HatMP-linux-x64.AppImage.sig')) return 'SIGDATA\n';
      if (path.endsWith('out-latest.json')) {
        if (outManifest === undefined) {
          const error = new Error('ENOENT');
          error.code = 'ENOENT';
          throw error;
        }
        return JSON.stringify(outManifest);
      }
      if (path.endsWith('merge-latest.json')) {
        if (mergeManifest === undefined) {
          const error = new Error('ENOENT');
          error.code = 'ENOENT';
          throw error;
        }
        return JSON.stringify(mergeManifest);
      }
      throw new Error(`unexpected read: ${path}`);
    });
  }

  const options = () => ({
    platform: 'linux-x86_64',
    file: FILE,
    out: 'release/out-latest.json',
    notes: 'Fixes',
    merge: [],
  });

  it('writes a fresh manifest with the signature and the release URL', () => {
    setup();

    const manifest = generateManifest(options());

    expect(manifest.version).toBe('1.2.3');
    expect(manifest.notes).toBe('Fixes');
    expect(manifest.platforms['linux-x86_64']).toEqual({
      signature: 'SIGDATA',
      url: `${RELEASE_BASE}/HatMP-linux-x64.AppImage`,
    });
    expect(writeFileSync).toHaveBeenCalledWith(
      resolve(cwd, 'release/out-latest.json'),
      `${JSON.stringify(manifest, null, 2)}\n`
    );
  });

  it('keeps the other platforms of an existing manifest with the same version', () => {
    setup({
      outManifest: {
        version: '1.2.3',
        platforms: { 'windows-x86_64': { signature: 'W', url: 'u-w' } },
      },
    });

    const manifest = generateManifest(options());

    expect(Object.keys(manifest.platforms)).toEqual(['linux-x86_64', 'windows-x86_64']);
  });

  it('discards the platforms of an existing manifest with another version', () => {
    setup({
      outManifest: {
        version: '1.0.0',
        platforms: { 'windows-x86_64': { signature: 'OLD', url: 'old' } },
      },
    });

    const manifest = generateManifest(options());

    expect(Object.keys(manifest.platforms)).toEqual(['linux-x86_64']);
  });

  it('overwrites the entry of the platform being built', () => {
    setup({
      outManifest: {
        version: '1.2.3',
        platforms: { 'linux-x86_64': { signature: 'STALE', url: 'stale' } },
      },
    });

    const manifest = generateManifest(options());

    expect(manifest.platforms['linux-x86_64'].signature).toBe('SIGDATA');
    expect(manifest.platforms['linux-x86_64'].url).toBe(`${RELEASE_BASE}/HatMP-linux-x64.AppImage`);
  });

  it('merges the platforms of manifests built on other machines', () => {
    setup({
      mergeManifest: {
        version: '1.2.3',
        platforms: { 'windows-x86_64': { signature: 'W', url: 'u-w' } },
      },
    });

    const manifest = generateManifest({ ...options(), merge: ['release/merge-latest.json'] });

    expect(manifest.platforms['windows-x86_64']).toEqual({ signature: 'W', url: 'u-w' });
  });

  it('ignores merged manifests built for another version', () => {
    setup({
      mergeManifest: { version: '9.9.9', platforms: { 'windows-x86_64': { signature: 'W', url: 'u-w' } } },
    });

    const manifest = generateManifest({ ...options(), merge: ['release/merge-latest.json'] });

    expect(manifest.platforms).not.toHaveProperty('windows-x86_64');
  });

  it('tolerates a missing --out manifest but rethrows a missing --merge file', () => {
    setup({ outManifest: undefined, mergeManifest: undefined });

    expect(() => generateManifest(options())).not.toThrow();
    expect(() => generateManifest({ ...options(), merge: ['release/merge-latest.json'] })).toThrow();
  });
});

describe('main', () => {
  it('parses the command line, generates the manifest and logs the platforms', () => {
    const CONF = JSON.stringify({
      version: '1.2.3',
      plugins: { updater: { endpoints: [ENDPOINT] } },
    });
    readFileSync.mockImplementation((p) => {
      const path = String(p);
      if (path.endsWith('tauri.conf.json')) return CONF;
      if (path.endsWith('.exe.sig')) return 'SIG\n';
      const error = new Error('ENOENT');
      error.code = 'ENOENT';
      throw error;
    });
    const log = vi.fn();

    main(['--platform', 'windows-x86_64', '--file', 'release/app.exe', '--out', 'release/latest.json'], { log });

    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('latest.json generated:release/latest.json (windows-x86_64)')
    );
    const written = JSON.parse(writeFileSync.mock.calls[0][1]);
    expect(written.version).toBe('1.2.3');
    expect(written.platforms['windows-x86_64'].url).toBe(
      'https://github.com/Codyxander/HatMP/releases/download/v1.2.3/app.exe'
    );
  });

  it('propagates the usage error of parseCliArgs', () => {
    expect(() => main([], { log: () => {} })).toThrow(USAGE);
  });
});
