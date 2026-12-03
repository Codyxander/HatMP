// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { describe, expect, it, vi } from 'vitest';
import { exists, mkdir, readDir, readFile, readTextFile, remove, writeFile, writeTextFile } from '@tauri-apps/plugin-fs';
import {
  FsError,
  fsExists,
  fsMkdir,
  fsReadDir,
  fsReadFile,
  fsReadText,
  fsRemove,
  fsWriteFile,
  fsWriteText,
} from '../../src/tauri/fs.ts';

const PATH = '/data/file.txt';
const failure = new Error('disk error');
const BYTE = 1;
const OTHER_BYTE = BYTE + BYTE;

describe('@tauri/fs success paths', () => {
  it('reads text and bytes', async () => {
    vi.mocked(readTextFile).mockResolvedValue('hello');
    vi.mocked(readFile).mockResolvedValue(new Uint8Array([BYTE]));
    await expect(fsReadText(PATH)).resolves.toBe('hello');
    await expect(fsReadFile(PATH)).resolves.toEqual(new Uint8Array([BYTE]));
    expect(readTextFile).toHaveBeenCalledWith(PATH, undefined);
  });

  it('writes text and bytes, forwarding the options', async () => {
    const options = { append: true };
    const data = new Uint8Array([OTHER_BYTE]);
    await fsWriteText(PATH, 'x', options);
    await fsWriteFile(PATH, data, options);
    expect(writeTextFile).toHaveBeenCalledWith(PATH, 'x', options);
    expect(writeFile).toHaveBeenCalledWith(PATH, data, options);
  });

  it('checks existence, removes, creates directories and lists them', async () => {
    vi.mocked(exists).mockResolvedValue(true);
    vi.mocked(readDir).mockResolvedValue([]);
    await expect(fsExists(PATH)).resolves.toBe(true);
    await fsRemove(PATH, { recursive: true });
    await fsMkdir('/data', { recursive: true });
    await expect(fsReadDir('/data')).resolves.toEqual([]);
    expect(remove).toHaveBeenCalledWith(PATH, { recursive: true });
    expect(mkdir).toHaveBeenCalledWith('/data', { recursive: true });
  });
});

describe('@tauri/fs failures', () => {
  const cases: Array<[string, () => Promise<unknown>, () => void]> = [
    ['fsReadText', () => fsReadText(PATH), () => vi.mocked(readTextFile).mockRejectedValue(failure)],
    ['fsReadFile', () => fsReadFile(PATH), () => vi.mocked(readFile).mockRejectedValue(failure)],
    ['fsWriteText', () => fsWriteText(PATH, ''), () => vi.mocked(writeTextFile).mockRejectedValue(failure)],
    ['fsWriteFile', () => fsWriteFile(PATH, new Uint8Array()), () => vi.mocked(writeFile).mockRejectedValue(failure)],
    ['fsExists', () => fsExists(PATH), () => vi.mocked(exists).mockRejectedValue(failure)],
    ['fsRemove', () => fsRemove(PATH), () => vi.mocked(remove).mockRejectedValue(failure)],
    ['fsMkdir', () => fsMkdir(PATH), () => vi.mocked(mkdir).mockRejectedValue(failure)],
    ['fsReadDir', () => fsReadDir(PATH), () => vi.mocked(readDir).mockRejectedValue(failure)],
  ];

  it.each(cases)('%s wraps the failure in an FsError naming the path', async (name, call, arrange) => {
    arrange();
    const error = await call().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FsError);
    expect(error).toMatchObject({ name: 'FsError', cause: failure });
    expect((error as Error).message).toContain(name);
    expect((error as Error).message).toContain(PATH);
  });
});
