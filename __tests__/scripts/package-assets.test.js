// @ts-nocheck -- plain-JS Vitest tests: mocks and Node interop are exercised at runtime, not by checkJs.
// @vitest-environment node
// Unit tests for scripts/package-assets.js.
//
// The side-effect dependencies are mocked at module level (dotenv, archiver's
// ZipArchive, @aws-sdk/client-s3, sharp); the zip "writer" records entry names and
// writes them into a real temporary file, so sha256/stat round-trips stay real.
// File-system fixtures use a temporary directory, never the repo's resources/.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.mock('dotenv', () => ({ default: { config: vi.fn() } }));

vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: vi.fn(),
  PutObjectCommand: class {
    /** @param {unknown} input */
    constructor(input) {
      this.input = input;
    }
  },
  GetObjectCommand: class {
    /** @param {unknown} input */
    constructor(input) {
      this.input = input;
    }
  },
}));

vi.mock('sharp', () => ({ default: vi.fn() }));

vi.mock('archiver', () => ({ ZipArchive: vi.fn() }));

import { ZipArchive } from 'archiver';
import { PutObjectCommand, S3Client, GetObjectCommand } from '@aws-sdk/client-s3';import sharp from 'sharp';
import {
  ZIP_ENTRY_DATE,
  ZIP_ENTRY_MODE,
  buildPack,
  buildAndroidZip,
  cleanupOutputDir,
  collectFiles,
  compressForAndroid,
  createR2Client,
  describeR2Error,
  dirSize,
  findPackDirs,
  getR2Config,
  looseFilesIn,
  main,
  newStats,
  nextPackVersion,
  packIdFor,
  parseArgs,
  putZip,
  sortPaths,
  uploadPackIfChanged,
  zipDirectory,
} from '../../scripts/package-assets.js';

/** An S3-like client mock whose send() silences and closes the streamed body. */
/** @param {{ input?: { Body?: { on?: (event: string, listener: () => void) => void, destroy?: () => void } } }} [command] */
function discardBody(command) {
  const body = command?.input?.Body;
  if (!body) return;
  // A pending open() would otherwise surface as an unhandled 'error' event.
  body.on?.('error', () => {});
  body.destroy?.();
}

/** @type {string} Temporary working directory recreated for each test. */
let tmp;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'hatmp-package-assets-'));
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

/** Creates a file under the temporary directory, creating parent directories. */
/** @param {string} relativePath @param {string} [content] @returns {string} */
function fixture(relativePath, content = 'x') {
  const path = join(tmp, relativePath);
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, content);
  return path;
}

/** Installs a fake ZipArchive that writes the sorted entry names to the output file. */
function installFakeZip() {
  // A plain `function` (not an arrow): ZipArchive is called with `new`.
  ZipArchive.mockImplementation(function () {
    // Extra members bolted onto the EventEmitter; typed once, up front.
    const archive = /** @type {EventEmitter & {
      entries: string[], output: { write: (s: string) => void, end: () => void } | null,
      pipe: (output: unknown) => void, append: (content: unknown, meta: { name: string }) => void,
      finalize: () => Promise<void>, abort: () => void,
    }} */ (new EventEmitter());
    archive.entries = [];
    archive.output = null;
    archive.pipe = vi.fn((output) => {
      archive.output = /** @type {NonNullable<typeof archive.output>} */ (output);
    });
    archive.append = vi.fn((content, meta) => {
      archive.entries.push(meta.name);
      // The real archive consumes the stream; without this the open file
      // handle would error asynchronously once the fixture is deleted.
      if (content && typeof content.destroy === 'function') content.destroy();
      archive.emit('entry', meta);
    });
    archive.finalize = vi.fn(async () => {
      // Write through the stream: it was opened (and truncated the file) lazily,
      // so writing directly to the path afterwards would be wiped by `end()`.
      archive.output.write(archive.entries.join('\n'));
      // The script awaits the output stream's `close` event after finalize.
      archive.output.end();
    });
    archive.abort = vi.fn(() => {
      archive.output?.end();
    });
    return archive;
  });
}

/** Installs a sharp mock whose chain resolves to a fixed buffer and records its calls. */
function installFakeSharp(output = 'compressed') {
  const calls = { resize: [], jpeg: [], webp: [], png: [] };
  sharp.mockImplementation((buffer) => {
    const chain = {
      resize: vi.fn((...args) => {
        calls.resize.push(args);
        return chain;
      }),
      jpeg: vi.fn((...args) => {
        calls.jpeg.push(args);
        return chain;
      }),
      webp: vi.fn((...args) => {
        calls.webp.push(args);
        return chain;
      }),
      png: vi.fn((...args) => {
        calls.png.push(args);
        return chain;
      }),
      toBuffer: vi.fn(async () => Buffer.from(`${output}:${buffer.toString('utf8')}`)),
    };
    return chain;
  });
  return calls;
}

describe('module constants', () => {
  it('uses the earliest date a zip entry can carry and a fixed mode', () => {
    expect(ZIP_ENTRY_DATE.getTime()).toBe(Date.UTC(1980, 0, 1));
    expect(ZIP_ENTRY_MODE).toBe(0o644);
  });
});

describe('compressForAndroid', () => {
  it('returns non-raster buffers untouched without calling sharp', async () => {
    installFakeSharp();
    const buffer = Buffer.from('svg-content');
    await expect(compressForAndroid(buffer, '.svg')).resolves.toBe(buffer);
    await expect(compressForAndroid(buffer, '.txt')).resolves.toBe(buffer);
    await expect(compressForAndroid(buffer, '.mp4')).resolves.toBe(buffer);
    expect(sharp).not.toHaveBeenCalled();
  });

  it('resizes inside 1280 and encodes .jpg at quality 75', async () => {
    const calls = installFakeSharp('jpg');
    const buffer = Buffer.from('jpeg-bytes');

    const result = await compressForAndroid(buffer, '.jpg');

    expect(result.toString('utf8')).toBe('jpg:jpeg-bytes');
    expect(calls.resize[0]).toEqual([1280, 1280, { fit: 'inside', withoutEnlargement: true }]);
    expect(calls.jpeg[0]).toEqual([{ quality: 75 }]);
  });

  it('accepts .JPEG case-insensitively', async () => {
    installFakeSharp();
    await expect(compressForAndroid(Buffer.from('a'), '.JPEG')).resolves.toBeDefined();
    expect(sharp).toHaveBeenCalled();
  });

  it('encodes .webp at quality 75', async () => {
    const calls = installFakeSharp();
    await compressForAndroid(Buffer.from('a'), '.webp');
    expect(calls.webp[0]).toEqual([{ quality: 75 }]);
  });

  it('encodes .png losslessly with level 9 and adaptive filtering', async () => {
    const calls = installFakeSharp();
    await compressForAndroid(Buffer.from('a'), '.png');
    expect(calls.png[0]).toEqual([{ compressionLevel: 9, adaptiveFiltering: true }]);
  });
});

describe('sortPaths', () => {
  it('sorts in UTF-16 code-unit order and does not mutate the input', () => {
    const input = ['b.png', 'B.png', 'a10.png', 'a2.png'];
    const sorted = sortPaths(input);
    expect(sorted).toEqual(['B.png', 'a10.png', 'a2.png', 'b.png']);
    expect(input).toEqual(['b.png', 'B.png', 'a10.png', 'a2.png']);
  });
});

describe('packIdFor', () => {
  it('relativizes the pack directory against the resources root and joins with dashes', () => {
    expect(packIdFor('resources/images/room')).toBe('images-room');
    expect(packIdFor('resources/fonts')).toBe('fonts');
  });

  it('normalizes Windows separators', () => {
    expect(packIdFor('resources\\images\\room', 'resources')).toBe('images-room');
  });
});

describe('dirSize and findPackDirs', () => {
  it('sums file sizes recursively', async () => {
    fixture('resources/fonts/a.ttf', '12345');
    fixture('resources/fonts/sub/b.ttf', '1');

    await expect(dirSize(join(tmp, 'resources/fonts'))).resolves.toBe(6);
  });

  it('returns a single pack when the directory is under the cap', async () => {
    fixture('resources/fonts/a.ttf', '12345');

    await expect(findPackDirs(join(tmp, 'resources/fonts'), 100)).resolves.toEqual([
      { dir: join(tmp, 'resources/fonts'), size: 5 },
    ]);
  });

  it('splits an over-cap directory into one pack per sub-directory', async () => {
    fixture('resources/images/big/a.png', '1234567890');
    fixture('resources/images/big/b.png', '1234567890');
    fixture('resources/images/big/sub/c.png', '1');

    const packs = await findPackDirs(join(tmp, 'resources/images/big'), 15);

    expect(packs.map((p) => p.dir)).toEqual([
      join(tmp, 'resources/images/big/sub'),
      join(tmp, 'resources/images/big'),
    ]);
    expect(packs.find((p) => p.dir.endsWith('sub')).size).toBe(1);
    expect(packs.find((p) => p.dir.endsWith('big')).isLooseFiles).toBe(true);
  });

  it('packs loose files of an over-cap directory as a separate pack', async () => {
    fixture('resources/images/room/sub/c.png', '1234567890');
    fixture('resources/images/room/a.txt', '1234567890');
    fixture('resources/images/room/b.txt', '1234567890');

    const packs = await findPackDirs(join(tmp, 'resources/images/room'), 15);

    const loose = packs.find((p) => p.isLooseFiles);
    expect(loose).toEqual({ dir: join(tmp, 'resources/images/room'), size: 20, isLooseFiles: true });
    expect(packs.find((p) => !p.isLooseFiles).dir).toBe(join(tmp, 'resources/images/room/sub'));
    expect(packs).toHaveLength(2);
  });

  it('warns and ships an over-cap directory without sub-directories as one pack', async () => {
    fixture('resources/fonts/a.ttf', '1234567890');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const packs = await findPackDirs(join(tmp, 'resources/fonts'), 5);

    expect(packs).toEqual([{ dir: join(tmp, 'resources/fonts'), size: 10 }]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('no further subdirectories');
  });
});

describe('collectFiles and looseFilesIn', () => {
  it('lists files recursively, relative to the base, with forward slashes and sorted', async () => {
    fixture('pack/sub/b.txt', '1');
    fixture('pack/a.txt', '1');

    await expect(collectFiles(join(tmp, 'pack'))).resolves.toEqual(['a.txt', 'sub/b.txt']);
  });

  it('lists only the files directly inside a directory', async () => {
    fixture('pack/a.txt', '1');
    fixture('pack/sub/b.txt', '1');

    await expect(looseFilesIn(join(tmp, 'pack'))).resolves.toEqual(['a.txt']);
  });
});

describe('zipDirectory and buildAndroidZip', () => {
  it('writes a zip whose entries are the sorted files of the directory', async () => {
    installFakeZip();
    fixture('pack/b.txt', '2');
    fixture('pack/a.txt', '1');
    const dest = join(tmp, 'out/pack.zip');

    await zipDirectory(join(tmp, 'pack'), dest);

    expect(readFileSync(dest, 'utf8')).toBe('a.txt\nb.txt');
    expect(ZipArchive).toHaveBeenCalledWith({ zlib: { level: 9 } });
  });

  it('zips only the given files when filesOnly is passed', async () => {
    installFakeZip();
    fixture('pack/a.txt', '1');
    fixture('pack/b.txt', '2');
    const dest = join(tmp, 'out/pack.zip');

    await zipDirectory(join(tmp, 'pack'), dest, ['b.txt']);

    expect(readFileSync(dest, 'utf8')).toBe('b.txt');
  });

  it('compresses each file through compressForAndroid in the android variant', async () => {
    installFakeSharp('android');
    installFakeZip();
    fixture('pack/a.png', 'png-bytes');
    fixture('pack/readme.md', 'text');
    const dest = join(tmp, 'out/pack-android.zip');

    await buildAndroidZip(join(tmp, 'pack'), dest);

    // Entry names are still the relative paths; the content is the compressed buffer.
    expect(readFileSync(dest, 'utf8')).toBe('a.png\nreadme.md');
  });

  it('aborts the archive and rethrows when a source file cannot be read', async () => {
    installFakeZip();
    const dest = join(tmp, 'out/pack.zip');

    await expect(zipDirectory(join(tmp, 'missing-pack'), dest)).rejects.toThrow();
  });
});

describe('cleanupOutputDir', () => {
  it('removes the output directory and tolerates a missing one', async () => {
    fixture('out/pack.zip', '1');
    await cleanupOutputDir(join(tmp, 'out'));
    expect(existsSync(join(tmp, 'out'))).toBe(false);
    await expect(cleanupOutputDir(join(tmp, 'never-existed'))).resolves.toBeUndefined();
  });
});

describe('getR2Config', () => {
  const ENV_KEYS = ['R2_BUCKET_NAME', 'R2_PUBLIC_BASE_URL', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'];

  beforeEach(() => {
    for (const key of ENV_KEYS) vi.stubEnv(key, '');
  });

  it('throws when a variable is missing and required', () => {
    vi.stubEnv('R2_BUCKET_NAME', 'bucket');
    expect(() => getR2Config()).toThrow('R2_BUCKET_NAME, R2_PUBLIC_BASE_URL, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY must be set');
  });

  it('returns null when not required', () => {
    expect(getR2Config({ required: false })).toBeNull();
  });

  it('returns the configuration when every variable is set', () => {
    vi.stubEnv('R2_BUCKET_NAME', 'bucket');
    vi.stubEnv('R2_PUBLIC_BASE_URL', 'https://cdn.example.com');
    vi.stubEnv('R2_ACCOUNT_ID', 'acct');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');

    expect(getR2Config()).toEqual({ bucket: 'bucket', accountId: 'acct', accessKeyId: 'key', secretAccessKey: 'secret' });
  });
});

describe('createR2Client', () => {
  it('builds an S3 client pointed at the account endpoint with checksums when required', () => {
    const client = createR2Client({ accountId: 'acct', accessKeyId: 'key', secretAccessKey: 'secret' });

    expect(S3Client).toHaveBeenCalledWith({
      region: 'auto',
      endpoint: 'https://acct.r2.cloudflarestorage.com',
      credentials: { accessKeyId: 'key', secretAccessKey: 'secret' },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
    expect(client).toBeInstanceOf(S3Client);
  });
});

describe('describeR2Error', () => {
  it('prefers $metadata.httpStatusCode and the body text', () => {
    expect(
      describeR2Error({ $metadata: { httpStatusCode: 503 }, $responseBodyText: 'Service Unavailable' })
    ).toBe('HTTP 503: Service Unavailable');
  });

  it('falls back to $response.statusCode and decodes a Uint8Array body', () => {
    const body = new TextEncoder().encode('bad gateway');
    expect(describeR2Error({ $response: { statusCode: 502, body } })).toBe('HTTP 502: bad gateway');
  });

  it('collapses whitespace and truncates the preview to 500 characters', () => {
    const body = `${'a'.repeat(600)}  ${'b'.repeat(600)}`;
    const result = describeR2Error({ $metadata: { httpStatusCode: 400 }, $responseBodyText: body });
    expect(result).toMatch(/^HTTP 400: a{500}$/);
  });

  it('says so when no body is available', () => {
    expect(describeR2Error({})).toBe('HTTP unknown: (response body not available)');
    expect(describeR2Error('boom')).toBe('HTTP unknown: (response body not available)');
  });
});

describe('putZip', () => {
  it('uploads the zip as a streamed body with an up-front length', async () => {
    fixture('out/pack.zip', 'zip-bytes');
    const client = { send: vi.fn(async (command) => {
      discardBody(command);
      return {};
    }) };

    await putZip(client, 'bucket', 'packs/pack-v1.zip', join(tmp, 'out/pack.zip'));

    expect(client.send).toHaveBeenCalledTimes(1);
    const command = client.send.mock.calls[0][0];
    expect(command.input.Bucket).toBe('bucket');
    expect(command.input.Key).toBe('packs/pack-v1.zip');
    expect(command.input.ContentLength).toBe(9);
    expect(command.input.ContentType).toBe('application/zip');
  });

  it('retries a transient failure with a fresh stream', async () => {
    fixture('out/pack.zip', 'zip-bytes');
    const send = vi.fn(async (command) => {
      discardBody(command);
      if (send.mock.calls.length === 1) throw new Error('flaky');
      return {};
    });
    const client = { send };

    await putZip(client, 'bucket', 'key', join(tmp, 'out/pack.zip'), { retryDelayMs: 1 });

    expect(client.send).toHaveBeenCalledTimes(2);
  });

  it('throws after the last attempt', async () => {
    fixture('out/pack.zip', 'zip-bytes');
    const send = vi.fn(async (command) => {
      discardBody(command);
      throw new Error('down');
    });
    const client = { send };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(
      putZip(client, 'bucket', 'key', join(tmp, 'out/pack.zip'), { maxAttempts: 2, retryDelayMs: 1 })
    ).rejects.toThrow('down');
    expect(client.send).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});

describe('uploadPackIfChanged', () => {
  const base = () => ({ url: 'packs/pack-v1.zip', zipPath: join(tmp, 'pack.zip'), id: 'pack', sha256: 'abc' });

  it('skips the upload when the sha256 and the url are unchanged', async () => {
    const client = { send: vi.fn() };
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});

    const uploaded = await uploadPackIfChanged(client, 'bucket', {
      ...base(),
      previous: { sha256: 'abc', url: 'packs/pack-v1.zip' },
      logMessage: '[package-assets] uploading',
    });

    expect(uploaded).toBe(false);
    expect(client.send).not.toHaveBeenCalled();
    expect(log.mock.calls[0][0]).toContain('unchanged, skipping upload');
  });

  it('uploads when the content changed', async () => {
    fixture('pack.zip', 'zip-bytes');
    const client = {
      send: vi.fn(async (command) => {
        discardBody(command);
        return {};
      }),
    };

    const uploaded = await uploadPackIfChanged(client, 'bucket', {
      ...base(),
      previous: { sha256: 'old', url: 'packs/pack-v1.zip' },
      logMessage: '[package-assets] uploading',
    });

    expect(uploaded).toBe(true);
    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it('uploads when only the url changed (the other tier bumped the version)', async () => {
    fixture('pack.zip', 'zip-bytes');
    const client = {
      send: vi.fn(async (command) => {
        discardBody(command);
        return {};
      }),
    };

    const uploaded = await uploadPackIfChanged(client, 'bucket', {
      ...base(),
      previous: { sha256: 'abc', url: 'packs/pack-v0.zip' },
      logMessage: '[package-assets] uploading',
    });

    expect(uploaded).toBe(true);
    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it('reports a would-upload in dry-run mode without sending anything', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});

    const uploaded = await uploadPackIfChanged(null, undefined, {
      ...base(),
      previous: null,
      logMessage: '[package-assets] uploading',
      dryRun: true,
    });

    expect(uploaded).toBe(true);
    expect(log.mock.calls[0][0]).toContain('[dry-run] would upload');
  });

  it('throws in a real run without a client or a bucket', async () => {
    await expect(
      uploadPackIfChanged(null, undefined, { ...base(), previous: null, logMessage: 'x' })
    ).rejects.toThrow('R2 client and bucket are required to upload packs');
  });
});

describe('nextPackVersion', () => {
  it('keeps the version when both sha256 are unchanged', () => {
    const previous = { sha256: 'a', android: { sha256: 'b' }, version: 7 };
    expect(nextPackVersion(previous, 'a', 'b')).toBe(7);
  });

  it('bumps when the main sha256 changed', () => {
    const previous = { sha256: 'a', android: { sha256: 'b' }, version: 7 };
    expect(nextPackVersion(previous, 'a2', 'b')).toBe(8);
  });

  it('bumps when the android sha256 changed', () => {
    const previous = { sha256: 'a', android: { sha256: 'b' }, version: 7 };
    expect(nextPackVersion(previous, 'a', 'b2')).toBe(8);
  });

  it('starts at 1 without a previous pack', () => {
    expect(nextPackVersion(null, 'a', 'b')).toBe(1);
    expect(nextPackVersion(undefined, 'a', 'b')).toBe(1);
  });
});

describe('newStats', () => {
  it('starts at zero', () => {
    expect(newStats()).toEqual({ zipsUploaded: 0, bytesUploaded: 0, packs: 0 });
  });
});

describe('buildPack', () => {
  const resourcesRoot = () => join(tmp, 'resources');

  function makeCtx(overrides = {}) {
    return {
      client: {
        send: vi.fn(async (command) => {
          discardBody(command);
          return {};
        }),
      },
      bucket: 'bucket',
      outputDir: join(tmp, 'out'),
      resourcesRoot: resourcesRoot(),
      stats: newStats(),
      ...overrides,
    };
  }

  it('builds both tiers, uploads them and returns the manifest entry', async () => {
    installFakeZip();
    fixture('resources/images/room/a.png', 'png');
    const ctx = makeCtx();

    const pack = await buildPack(ctx, { dir: join(tmp, 'resources/images/room'), size: 3 }, {});

    expect(pack.id).toBe('images-room');
    expect(pack.path).toBe('images\\room'.replaceAll('\\', '/'));
    expect(pack.version).toBe(1);
    expect(pack.url).toBe('packs/images-room-v1.zip');
    expect(pack.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(pack.size).toBe(statSync(join(tmp, 'out/images-room.zip')).size);
    expect(pack.loose).toBeUndefined();
    expect(pack.android).toEqual({
      url: 'packs/images-room-android-v1.zip',
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      size: statSync(join(tmp, 'out/images-room-android.zip')).size,
    });
    expect(existsSync(join(tmp, 'out/images-room.zip'))).toBe(true);
    expect(existsSync(join(tmp, 'out/images-room-android.zip'))).toBe(true);
    expect(ctx.client.send).toHaveBeenCalledTimes(2);
    expect(ctx.stats).toEqual({
      packs: 1,
      zipsUploaded: 2,
      bytesUploaded: pack.size + pack.android.size,
    });
  });

  it('returns null when --only does not match the pack id', async () => {
    installFakeZip();
    fixture('resources/images/room/a.png', 'png');
    const ctx = makeCtx({ only: 'fonts' });

    await expect(buildPack(ctx, { dir: join(tmp, 'resources/images/room'), size: 3 }, {})).resolves.toBeNull();
  });

  it('keeps the version and skips uploads when neither tier changed', async () => {
    installFakeZip();
    fixture('resources/images/room/a.png', 'png');
    const ctx = makeCtx();
    const first = await buildPack(ctx, { dir: join(tmp, 'resources/images/room'), size: 3 }, {});
    const previousById = {
      'images-room': { sha256: first.sha256, version: 1, url: first.url, android: first.android },
    };
    const ctx2 = makeCtx();

    const second = await buildPack(ctx2, { dir: join(tmp, 'resources/images/room'), size: 3 }, previousById);

    expect(second.version).toBe(1);
    expect(second.url).toBe('packs/images-room-v1.zip');
    expect(ctx2.client.send).not.toHaveBeenCalled();
  });

  it('suffixes the id with -loose and zips only the loose files', async () => {
    installFakeZip();
    fixture('resources/images/a.png', 'png');
    fixture('resources/images/note.txt', 'text');
    fixture('resources/images/room/b.png', 'png');
    const ctx = makeCtx();

    const pack = await buildPack(ctx, { dir: join(tmp, 'resources/images'), size: 8, isLooseFiles: true }, {});

    expect(pack.id).toBe('images-loose');
    expect(pack.loose).toBe(true);
    expect(readFileSync(join(tmp, 'out/images-loose.zip'), 'utf8')).toBe('a.png\nnote.txt');
  });

  it('returns null for a loose pack with no loose files at all', async () => {
    installFakeZip();
    fixture('resources/images/room/b.png', 'png');
    const ctx = makeCtx();

    await expect(
      buildPack(ctx, { dir: join(tmp, 'resources/images'), size: 3, isLooseFiles: true }, {})
    ).resolves.toBeNull();
  });
});

describe('parseArgs', () => {
  it('defaults to a real run of every pack', () => {
    expect(parseArgs([])).toEqual({ dryRun: false, only: null });
  });

  it('parses --dry-run and --only=', () => {
    expect(parseArgs(['--dry-run', '--only=room'])).toEqual({ dryRun: true, only: 'room' });
  });

  it('throws on an unknown argument', () => {
    expect(() => parseArgs(['--force'])).toThrow('unknown argument "--force"');
  });

  it('throws when --only has no value', () => {
    expect(() => parseArgs(['--only='])).toThrow('--only needs a value');
  });

  it('refuses --only without --dry-run', () => {
    expect(() => parseArgs(['--only=room'])).toThrow('--only builds a partial manifest');
  });
});

describe('main', () => {
  function stubR2Env() {
    vi.stubEnv('R2_BUCKET_NAME', 'bucket');
    vi.stubEnv('R2_PUBLIC_BASE_URL', 'https://cdn.example.com');
    vi.stubEnv('R2_ACCOUNT_ID', 'acct');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
  }

  it('builds every pack in dry-run mode without credentials and publishes nothing', async () => {
    installFakeZip();
    fixture('resources/images/room/a.png', 'png');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});

    await main({ dryRun: true, sourceRoots: [join(tmp, 'resources/images')], outputDir: join(tmp, 'out'), resourcesRoot: join(tmp, 'resources') });

    const output = log.mock.calls.map((c) => c[0]).join('\n');
    expect(output).toContain('no R2 credentials');
    expect(output).toContain('1 pack(s) built');
    expect(output).toContain('nothing was sent and manifest.json was NOT published');
  });

  it('throws when the R2 credentials are missing', async () => {
    installFakeZip();
    fixture('resources/images/room/a.png', 'png');

    await expect(
      main({ sourceRoots: [join(tmp, 'resources/images')], outputDir: join(tmp, 'out') })
    ).rejects.toThrow('R2_BUCKET_NAME, R2_PUBLIC_BASE_URL, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY must be set');
  });

  it('fetches the previous manifest, builds the packs and publishes a new one', async () => {
    installFakeZip();
    fixture('resources/images/room/a.png', 'png');
    stubR2Env();
    const send = vi.fn(async (command) => {
      discardBody(command);
      return send.mock.calls.length === 1
        ? { Body: { transformToString: async () => JSON.stringify({ version: 3, packs: [] }) } }
        : {};
    });
    S3Client.mockImplementation(function () {
      return { send };
    });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});

    await main({ sourceRoots: [join(tmp, 'resources/images')], outputDir: join(tmp, 'out'), resourcesRoot: join(tmp, 'resources') });

    expect(send).toHaveBeenCalledTimes(4);
    expect(send.mock.calls[0][0]).toBeInstanceOf(GetObjectCommand);
    expect(send.mock.calls[1][0]).toBeInstanceOf(PutObjectCommand);
    expect(send.mock.calls[2][0]).toBeInstanceOf(PutObjectCommand);
    const publish = send.mock.calls[3][0];
    expect(publish).toBeInstanceOf(PutObjectCommand);
    expect(publish.input.Key).toBe('manifest.json');
    const manifest = JSON.parse(publish.input.Body);
    expect(manifest.version).toBe(4);
    expect(manifest.packs).toHaveLength(1);
    expect(manifest.packs[0].id).toBe('images');
    expect(log.mock.calls.at(-1)[0]).toContain('published manifest.json with 1 packs');
  });

  it('starts fresh when the previous manifest does not exist yet', async () => {
    installFakeZip();
    fixture('resources/images/room/a.png', 'png');
    stubR2Env();
    const notFound = Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey' });
    const send = vi.fn(async (command) => {
      discardBody(command);
      if (send.mock.calls.length === 1) throw notFound;
      return {};
    });
    S3Client.mockImplementation(function () {
      return { send };
    });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});

    await main({ sourceRoots: [join(tmp, 'resources/images')], outputDir: join(tmp, 'out'), resourcesRoot: join(tmp, 'resources') });

    expect(log.mock.calls.map((c) => c[0]).join('\n')).toContain('no existing manifest.json found on R2');
    expect(JSON.parse(send.mock.calls[3][0].input.Body).version).toBe(2);
  });

  it('rethrows manifest-fetch errors that are not the first-run case', async () => {
    installFakeZip();
    fixture('resources/images/room/a.png', 'png');
    stubR2Env();
    const send = vi.fn().mockRejectedValue(new Error('network down'));
    S3Client.mockImplementation(function () {
      return { send };
    });

    await expect(
      main({ sourceRoots: [join(tmp, 'resources/images')], outputDir: join(tmp, 'out') })
    ).rejects.toThrow('network down');
  });
});

describe('dotenv load order', () => {
  it('loads .env then .env.local at import time', async () => {
    vi.resetModules();
    await import('../../scripts/package-assets.js');
    const { default: dotenv } = await import('dotenv');
    expect(dotenv.config).toHaveBeenCalledTimes(2);
    const paths = dotenv.config.mock.calls.map((c) => c[0].path.replaceAll('\\', '/'));
    expect(paths.some((p) => p.endsWith('/.env'))).toBe(true);
    expect(paths.some((p) => p.endsWith('/.env.local'))).toBe(true);
  });
});
