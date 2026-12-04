// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  USAGE,
  buildManifest,
  generateManifest,
  main,
  parseCliArgs,
  releaseBaseUrl,
  safePath,
} from '../../scripts/updater-manifest.js';

const ENDPOINT = 'https://github.com/Codyxander/HatMP/releases/latest/download/latest.json';
const NOW = new Date('2026-03-04T05:06:07.891Z');

// safePath() is relative to process.cwd(): each test runs inside its own temporary "repository".
const originalCwd = process.cwd();
/** @type {string} */
let repo;

/**
 * @param {string} path
 * @param {string} content
 */
function write(path, content) {
  writeFileSync(join(repo, path), content);
}

/** @param {string} path */
function readManifest(path) {
  return JSON.parse(readFileSync(join(repo, path), 'utf8'));
}

beforeEach(() => {
  repo = realpathSync(mkdtempSync(join(tmpdir(), 'hatmp-updater-')));
  mkdirSync(join(repo, 'src-tauri'));
  write(
    'src-tauri/tauri.conf.json',
    JSON.stringify({ version: '1.2.3', plugins: { updater: { endpoints: [ENDPOINT] } } })
  );
  write('HatMP-windows-x64-setup.exe', 'binary');
  write('HatMP-windows-x64-setup.exe.sig', '  signature-windows\n');
  write('HatMP-linux-x64.AppImage', 'binary');
  write('HatMP-linux-x64.AppImage.sig', 'signature-linux\n');
  process.chdir(repo);
});

afterEach(() => {
  process.chdir(originalCwd);
  rmSync(repo, { recursive: true, force: true });
});

describe('safePath', () => {
  it('returns the canonical path of a file inside the working directory', () => {
    expect(safePath('HatMP-linux-x64.AppImage')).toBe(join(repo, 'HatMP-linux-x64.AppImage'));
  });

  it('accepts a file that does not exist yet when its parent is inside the working directory', () => {
    expect(safePath('latest.json')).toBe(join(repo, 'latest.json'));
  });

  it('accepts the working directory itself', () => {
    expect(safePath('.')).toBe(repo);
  });

  it('rejects a relative path that escapes the working directory', () => {
    expect(() => safePath('../outside.json')).toThrow(/Path outside the working directory/);
  });

  it('rejects an absolute path outside the working directory', () => {
    expect(() => safePath(join(tmpdir(), 'elsewhere.json'))).toThrow(/Path outside the working directory/);
  });

  it('throws when neither the file nor its parent directory exists', () => {
    expect(() => safePath('missing-dir/latest.json')).toThrow();
  });
});

describe('parseCliArgs', () => {
  const required = ['--platform', 'linux-x86_64', '--file', 'a.AppImage', '--out', 'latest.json'];

  it('parses the required options and applies the defaults', () => {
    expect(parseCliArgs(required)).toEqual({
      platform: 'linux-x86_64',
      file: 'a.AppImage',
      out: 'latest.json',
      notes: '',
      merge: [],
    });
  });

  it('accepts notes and several --merge options', () => {
    const parsed = parseCliArgs([...required, '--notes', 'Fixes', '--merge', 'a.json', '--merge', 'b.json']);
    expect(parsed.notes).toBe('Fixes');
    expect(parsed.merge).toEqual(['a.json', 'b.json']);
  });

  it.each([['--platform'], ['--file'], ['--out']])('throws the usage when %s is missing', (option) => {
    const index = required.indexOf(option);
    const args = required.filter((_, i) => i !== index && i !== index + 1);
    expect(() => parseCliArgs(args)).toThrow(USAGE);
  });

  it('throws on an unknown option', () => {
    expect(() => parseCliArgs([...required, '--unknown', 'x'])).toThrow();
  });
});

describe('releaseBaseUrl', () => {
  it('turns the "latest" endpoint into the download folder of the version', () => {
    expect(releaseBaseUrl(ENDPOINT, '1.2.3')).toBe('https://github.com/Codyxander/HatMP/releases/download/v1.2.3');
  });

  it('throws when the endpoint does not look like a GitHub "latest" download', () => {
    expect(() => releaseBaseUrl('https://example.com/latest.json', '1.2.3')).toThrow(/Unexpected updater endpoint/);
  });
});

describe('buildManifest', () => {
  it('drops the milliseconds from the publication date', () => {
    expect(buildManifest({ version: '1.0.0', notes: '', platforms: {}, now: NOW }).pub_date).toBe(
      '2026-03-04T05:06:07Z'
    );
  });

  it('sorts the platforms by key so the file is stable', () => {
    const entry = { signature: 's', url: 'u' };
    const manifest = buildManifest({
      version: '1.0.0',
      notes: 'n',
      platforms: { 'windows-x86_64': entry, 'android-aarch64': entry, 'linux-x86_64': entry },
      now: NOW,
    });
    expect(Object.keys(manifest.platforms)).toEqual(['android-aarch64', 'linux-x86_64', 'windows-x86_64']);
  });

  it('keeps the version and the notes', () => {
    const manifest = buildManifest({ version: '2.0.0', notes: 'Hello', platforms: {}, now: NOW });
    expect(manifest).toMatchObject({ version: '2.0.0', notes: 'Hello' });
  });

  it('defaults the date to the current time', () => {
    vi.useFakeTimers({ now: NOW });
    try {
      expect(buildManifest({ version: '1.0.0', notes: '', platforms: {} }).pub_date).toBe('2026-03-04T05:06:07Z');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('generateManifest', () => {
  const windows = {
    platform: 'windows-x86_64',
    file: 'HatMP-windows-x64-setup.exe',
    out: 'latest.json',
    notes: 'Notes',
    merge: /** @type {string[]} */ ([]),
    now: NOW,
  };
  const linux = { ...windows, platform: 'linux-x86_64', file: 'HatMP-linux-x64.AppImage' };

  it('writes the manifest with the trimmed signature and the release asset URL', () => {
    generateManifest(windows);

    expect(readManifest('latest.json')).toEqual({
      version: '1.2.3',
      notes: 'Notes',
      pub_date: '2026-03-04T05:06:07Z',
      platforms: {
        'windows-x86_64': {
          signature: 'signature-windows',
          url: 'https://github.com/Codyxander/HatMP/releases/download/v1.2.3/HatMP-windows-x64-setup.exe',
        },
      },
    });
  });

  it('ends the file with a newline', () => {
    generateManifest(windows);
    expect(readFileSync(join(repo, 'latest.json'), 'utf8').endsWith('}\n')).toBe(true);
  });

  it('keeps the platforms already present in the output for the same version', () => {
    generateManifest(windows);
    generateManifest(linux);

    expect(Object.keys(readManifest('latest.json').platforms)).toEqual(['linux-x86_64', 'windows-x86_64']);
  });

  it('replaces a platform that is generated again', () => {
    generateManifest(windows);
    write('HatMP-windows-x64-setup.exe.sig', 'new-signature');
    generateManifest(windows);

    expect(readManifest('latest.json').platforms['windows-x86_64'].signature).toBe('new-signature');
  });

  it('forgets the platforms of another version', () => {
    write(
      'latest.json',
      JSON.stringify({ version: '0.9.0', platforms: { 'android-aarch64': { signature: 'old', url: 'old' } } })
    );
    generateManifest(windows);

    expect(Object.keys(readManifest('latest.json').platforms)).toEqual(['windows-x86_64']);
  });

  it('adds the platforms of the --merge manifests of the same version only', () => {
    write(
      'other.json',
      JSON.stringify({ version: '1.2.3', platforms: { 'android-aarch64': { signature: 'a', url: 'a' } } })
    );
    write(
      'stale.json',
      JSON.stringify({ version: '0.0.1', platforms: { 'darwin-aarch64': { signature: 'd', url: 'd' } } })
    );
    generateManifest({ ...windows, merge: ['other.json', 'stale.json'] });

    expect(Object.keys(readManifest('latest.json').platforms)).toEqual(['android-aarch64', 'windows-x86_64']);
  });

  it('throws when a --merge manifest does not exist', () => {
    expect(() => generateManifest({ ...windows, merge: ['missing.json'] })).toThrow();
  });

  it('throws when the signature file is missing', () => {
    expect(() => generateManifest({ ...windows, file: 'HatMP-android-arm64.apk' })).toThrow();
  });

  it('throws when the existing output is not valid JSON', () => {
    write('latest.json', '{ not json');
    expect(() => generateManifest(windows)).toThrow(SyntaxError);
  });

  it('refuses an output path outside the working directory', () => {
    expect(() => generateManifest({ ...windows, out: '../latest.json' })).toThrow(/Path outside the working directory/);
  });

  it('reads the configuration from a custom confPath', () => {
    write(
      'custom.conf.json',
      JSON.stringify({ version: '9.9.9', plugins: { updater: { endpoints: [ENDPOINT] } } })
    );
    const manifest = generateManifest({ ...windows, confPath: 'custom.conf.json' });

    expect(manifest.version).toBe('9.9.9');
    expect(manifest.platforms['windows-x86_64']?.url).toContain('/download/v9.9.9/');
  });
});

describe('main', () => {
  it('generates the manifest from the command-line arguments and logs a summary', () => {
    const log = vi.fn();
    main(
      ['--platform', 'windows-x86_64', '--file', 'HatMP-windows-x64-setup.exe', '--out', 'latest.json'],
      { now: NOW, log }
    );

    expect(readManifest('latest.json').platforms).toHaveProperty('windows-x86_64');
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0]?.[0]).toContain('windows-x86_64');
  });

  it('throws the usage when the arguments are incomplete', () => {
    expect(() => main([], { log: vi.fn() })).toThrow(USAGE);
  });
});
