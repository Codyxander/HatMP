// @ts-nocheck -- plain-JS Vitest tests: mocks and Node interop are exercised at runtime, not by checkJs.
// @vitest-environment node
// Unit tests for scripts/clear-images.js.
// `run()` is exercised against a real temporary directory tree (the walk relies on
// fs.Dirent objects, which a hand-rolled fs mock would have to fake faithfully);
// everything else is tested directly. No fs mock is needed: the script only touches
// paths built from the `cwd` we pass it.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { formatSize, moveFile, parseArgs, run, videoRelativePath } from '../../scripts/clear-images.js';

/** @type {string} Temporary working directory recreated for each test. */
let cwd;

beforeEach(() => {
	cwd = mkdtempSync(join(tmpdir(), 'hatmp-clear-images-'));
});

afterEach(() => {
	rmSync(cwd, { recursive: true, force: true });
});

/** Creates a file under the temporary cwd, creating parent directories. */
/** @param {string} relativePath @param {string} [content] @returns {string} */
function fixture(relativePath, content = 'x') {
	const path = join(cwd, relativePath);
	mkdirSync(join(path, '..'), { recursive: true });
	writeFileSync(path, content);
	return path;
}

describe('parseArgs', () => {
	it('returns the defaults for an empty argument list', () => {
		expect(parseArgs([])).toEqual({
			apply: false,
			pruneEmpty: false,
			dir: 'resources/images',
			videoDir: 'resources/video',
			keepExt: new Set(),
		});
	});

	it('parses --apply and --prune-empty', () => {
		const options = parseArgs(['--apply', '--prune-empty']);
		expect(options.apply).toBe(true);
		expect(options.pruneEmpty).toBe(true);
	});

	it('parses --dir= and --video-dir=', () => {
		const options = parseArgs(['--dir=resources/other', '--video-dir=resources/other-video']);
		expect(options.dir).toBe('resources/other');
		expect(options.videoDir).toBe('resources/other-video');
	});

	it('parses --keep-ext= as a normalized, lower-case extension set', () => {
		const options = parseArgs(['--keep-ext=PSD, .ai']);
		expect(options.keepExt).toEqual(new Set(['.psd', '.ai']));
	});

	it('ignores the `--` separator some runners forward', () => {
		expect(parseArgs(['--', '--apply'])).toMatchObject({ apply: true });
	});

	it('throws on an unknown argument', () => {
		expect(() => parseArgs(['--force'])).toThrow('Unknown argument: --force');
	});
});

describe('formatSize', () => {
	it('formats bytes', () => {
		expect(formatSize(512)).toBe('512 B');
	});

	it('formats kilobytes', () => {
		expect(formatSize(2048)).toBe('2.0 kB');
	});

	it('formats megabytes', () => {
		expect(formatSize(3 * 1024 * 1024)).toBe('3.0 MB');
	});
});

describe('videoRelativePath', () => {
	it('drops the leading "room" segment', () => {
		expect(videoRelativePath(['room', '200_frontOffice', 'a.mp4'].join(sep))).toBe(
			join('200_frontOffice', 'a.mp4')
		);
	});

	it('matches "room" case-insensitively', () => {
		expect(videoRelativePath(['ROOM', 'a.mp4'].join(sep))).toBe('a.mp4');
	});

	it('keeps a path that does not start with "room"', () => {
		const relative = ['200_frontOffice', 'a.mp4'].join(sep);
		expect(videoRelativePath(relative)).toBe(relative);
	});

	it('keeps a bare file name', () => {
		expect(videoRelativePath('a.mp4')).toBe('a.mp4');
	});
});

describe('moveFile', () => {
	it('moves a file to a destination directory that does not exist yet', async () => {
		const from = fixture('images/room/a.mp4', 'video-bytes');
		const to = join(cwd, 'video/room/a.mp4');

		await moveFile(from, to);

		expect(readFileSync(to, 'utf8')).toBe('video-bytes');
		expect(existsSync(from)).toBe(false);
	});
});

describe('run', () => {
	/** Standard fixture: one video, one image, one non-image and a .gitignore, nested. */
	function buildStandardFixture() {
		fixture('resources/images/room/200_frontOffice/a.mp4', 'video-bytes');
		fixture('resources/images/room/200_frontOffice/b.png', 'png-bytes');
		fixture('resources/images/notes.txt', 'notes');
		fixture('resources/images/junk/.gitignore', 'ignore-me');
	}

	it('lists a plan in dry-run mode and changes nothing', async () => {
		buildStandardFixture();
		/** @type {string[]} */ const log = [];
		/** @type {string[]} */ const logError = [];

		const code = await run([], { cwd, log: (m) => log.push(m), logError: (m) => logError.push(m) });

		expect(code).toBe(0);
		expect(existsSync(join(cwd, 'resources/images/room/200_frontOffice/a.mp4'))).toBe(true);
		expect(existsSync(join(cwd, 'resources/images/notes.txt'))).toBe(true);
		const output = log.join('\n');
		expect(output).toContain('Dry run on');
		expect(output).toContain('would move');
		expect(output).toContain('would delete  junk\\.gitignore'.replaceAll('\\', sep));
		expect(output).toContain('Nothing was changed');
		expect(logError).toEqual([]);
	});

	it('moves videos and deletes non-images with --apply', async () => {
		buildStandardFixture();
		/** @type {string[]} */ const log = [];

		const code = await run(['--apply'], { cwd, log: (m) => log.push(m), logError: () => {} });

		expect(code).toBe(0);
		expect(existsSync(join(cwd, 'resources/images/room/200_frontOffice/a.mp4'))).toBe(false);
		expect(readFileSync(join(cwd, 'resources/video/200_frontOffice/a.mp4'), 'utf8')).toBe('video-bytes');
		expect(existsSync(join(cwd, 'resources/images/notes.txt'))).toBe(false);
		expect(existsSync(join(cwd, 'resources/images/junk/.gitignore'))).toBe(false);
		expect(existsSync(join(cwd, 'resources/images/room/200_frontOffice/b.png'))).toBe(true);
		expect(log.join('\n')).toContain('Done.');
	});

	it('removes a video that duplicates what is already at the destination', async () => {
		fixture('resources/images/room/a.mp4', 'same-bytes');
		fixture('resources/video/a.mp4', 'same-bytes');
		/** @type {string[]} */ const log = [];

		const code = await run(['--apply'], { cwd, log: (m) => log.push(m), logError: () => {} });

		expect(code).toBe(0);
		expect(existsSync(join(cwd, 'resources/images/room/a.mp4'))).toBe(false);
		expect(readFileSync(join(cwd, 'resources/video/a.mp4'), 'utf8')).toBe('same-bytes');
		expect(log.join('\n')).toContain('remove duplicate of');
	});

	it('leaves a conflicting video in place and exits 1', async () => {
		fixture('resources/images/room/a.mp4', 'new-bytes');
		fixture('resources/video/a.mp4', 'old-bytes');
		/** @type {string[]} */ const log = [];

		const code = await run([], { cwd, log: (m) => log.push(m), logError: () => {} });

		expect(code).toBe(1);
		expect(log.join('\n')).toContain('CONFLICT');
	});

	it('returns 1 from a dry run that has conflicts', async () => {
		fixture('resources/images/room/a.mp4', 'new-bytes');
		fixture('resources/video/a.mp4', 'old-bytes');

		const code = await run(['--apply'], { cwd, log: () => {}, logError: () => {} });

		expect(code).toBe(1);
		expect(existsSync(join(cwd, 'resources/images/room/a.mp4'))).toBe(true);
	});

	it('keeps the extensions given with --keep-ext', async () => {
		fixture('resources/images/art.psd', 'layers');
		fixture('resources/images/notes.txt', 'notes');

		const code = await run(['--apply', '--keep-ext=psd'], { cwd, log: () => {}, logError: () => {} });

		expect(code).toBe(0);
		expect(existsSync(join(cwd, 'resources/images/art.psd'))).toBe(true);
		expect(existsSync(join(cwd, 'resources/images/notes.txt'))).toBe(false);
	});

	it('never deletes a kept extension-listed video', async () => {
		fixture('resources/images/room/a.mp4', 'video-bytes');

		const code = await run(['--apply', '--keep-ext=mp4'], { cwd, log: () => {}, logError: () => {} });

		expect(code).toBe(0);
		expect(existsSync(join(cwd, 'resources/images/room/a.mp4'))).toBe(true);
		expect(existsSync(join(cwd, 'resources/video/a.mp4'))).toBe(false);
	});

	it('removes directories left empty with --prune-empty', async () => {
		fixture('resources/images/junk/.gitignore', 'ignore-me');

		const code = await run(['--apply', '--prune-empty'], { cwd, log: () => {}, logError: () => {} });

		expect(code).toBe(0);
		expect(existsSync(join(cwd, 'resources/images/junk'))).toBe(false);
	});

	it('returns 1 and logs the error for an unknown argument', async () => {
		/** @type {string[]} */ const logError = [];

		const code = await run(['--force'], { cwd, log: () => {}, logError: (m) => logError.push(m) });

		expect(code).toBe(1);
		expect(logError[0]).toBe('Unknown argument: --force');
	});

	it('refuses a --dir outside the working directory', async () => {
		/** @type {string[]} */ const logError = [];

		const code = await run(['--dir=../outside'], { cwd, log: () => {}, logError: (m) => logError.push(m) });

		expect(code).toBe(1);
		expect(logError[0]).toContain('Refusing --dir');
	});

	it('refuses a --video-dir that is not a sub-directory either', async () => {
		/** @type {string[]} */ const logError = [];

		const code = await run(['--video-dir=..'], { cwd, log: () => {}, logError: (m) => logError.push(m) });

		expect(code).toBe(1);
		expect(logError[0]).toContain('Refusing --video-dir');
	});

	it('refuses a --dir equal to the working directory', async () => {
		/** @type {string[]} */ const logError = [];

		const code = await run(['--dir=.'], { cwd, log: () => {}, logError: (m) => logError.push(m) });

		expect(code).toBe(1);
		expect(logError[0]).toContain('Refusing --dir');
	});

	it('refuses a --video-dir nested inside --dir', async () => {
		/** @type {string[]} */ const logError = [];

		const code = await run(['--dir=resources', '--video-dir=resources/video'], {
			cwd,
			log: () => {},
			logError: (m) => logError.push(m),
		});

		expect(code).toBe(1);
		expect(logError[0]).toContain('must not contain each other');
	});

	it('refuses a --dir that contains --video-dir (the other way around)', async () => {
		/** @type {string[]} */ const logError = [];

		const code = await run(['--dir=resources/video', '--video-dir=resources'], {
			cwd,
			log: () => {},
			logError: (m) => logError.push(m),
		});

		expect(code).toBe(1);
		expect(logError[0]).toContain('must not contain each other');
	});

	it('returns 1 when the --dir directory does not exist', async () => {
		/** @type {string[]} */ const logError = [];

		const code = await run(['--dir=resources/nope'], { cwd, log: () => {}, logError: (m) => logError.push(m) });

		expect(code).toBe(1);
		expect(logError[0]).toContain('Directory not found');
	});

	it('cleans another directory given with --dir and --video-dir', async () => {
		fixture('custom/src/a.mp4', 'video-bytes');
		fixture('custom/src/b.png', 'png-bytes');

		const code = await run(['--apply', '--dir=custom/src', '--video-dir=custom/dst'], {
			cwd,
			log: () => {},
			logError: () => {},
		});

		expect(code).toBe(0);
		expect(existsSync(join(cwd, 'custom/dst/a.mp4'))).toBe(true);
		expect(existsSync(join(cwd, 'custom/src/b.png'))).toBe(true);
	});
});
