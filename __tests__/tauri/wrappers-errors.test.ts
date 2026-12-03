// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// Shared contract of the thin wrappers of src/tauri/: success passes the plugin result through,
// a plugin failure is rethrown as the module's own error class with the original error as cause.

import { describe, expect, it, vi } from 'vitest';
import { invoke, convertFileSrc } from '@tauri-apps/api/core';
import { join, appLocalDataDir } from '@tauri-apps/api/path';
import { platform, version, arch } from '@tauri-apps/plugin-os';
import { exit, relaunch } from '@tauri-apps/plugin-process';
import { CoreError, tauriConvertFileSrc, tauriInvoke } from '../../src/tauri/core.ts';
import { PathError, pathAppLocalDataDir, pathJoin } from '../../src/tauri/path.ts';
import { OsError, osArch, osPlatform, osVersion } from '../../src/tauri/os.ts';
import { ProcessError, processExit, processRelaunch } from '../../src/tauri/process.ts';

const failure = new Error('plugin failed');
const EXIT_CODE = 3;
const SECOND_CALL = 2;

describe('@tauri/core', () => {
  it('forwards the command, arguments and options to invoke', async () => {
    vi.mocked(invoke).mockResolvedValue({ ok: true });
    await expect(tauriInvoke('cmd', { a: 1 }, { headers: {} })).resolves.toEqual({ ok: true });
    expect(invoke).toHaveBeenCalledWith('cmd', { a: 1 }, { headers: {} });
  });

  it('wraps an invoke failure in a CoreError', async () => {
    vi.mocked(invoke).mockRejectedValue(failure);
    const error = await tauriInvoke('cmd').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CoreError);
    expect(error).toMatchObject({ name: 'CoreError', cause: failure });
    expect((error as Error).message).toContain('"cmd"');
  });

  it('converts a path with the default "asset" protocol', () => {
    vi.mocked(convertFileSrc).mockReturnValue('asset://x');
    expect(tauriConvertFileSrc('/a/b.png')).toBe('asset://x');
    expect(convertFileSrc).toHaveBeenCalledWith('/a/b.png', 'asset');
  });

  it('wraps a convertFileSrc failure in a CoreError', () => {
    vi.mocked(convertFileSrc).mockImplementation(() => {
      throw failure;
    });
    expect(() => tauriConvertFileSrc('/a')).toThrow(CoreError);
  });
});

describe('@tauri/path', () => {
  it('joins path parts', async () => {
    vi.mocked(join).mockResolvedValue('a/b');
    await expect(pathJoin('a', 'b')).resolves.toBe('a/b');
    expect(join).toHaveBeenCalledWith('a', 'b');
  });

  it('returns the app local data directory', async () => {
    vi.mocked(appLocalDataDir).mockResolvedValue('/data');
    await expect(pathAppLocalDataDir()).resolves.toBe('/data');
  });

  it('wraps failures in a PathError that lists the parts', async () => {
    vi.mocked(join).mockRejectedValue(failure);
    vi.mocked(appLocalDataDir).mockRejectedValue(failure);
    const joinError = await pathJoin('a', 'b').catch((e: unknown) => e);
    expect(joinError).toBeInstanceOf(PathError);
    expect((joinError as Error).message).toContain('[a, b]');
    expect(joinError).toMatchObject({ cause: failure });
    await expect(pathAppLocalDataDir()).rejects.toBeInstanceOf(PathError);
  });
});

describe('@tauri/os', () => {
  it('returns platform, version and arch', () => {
    vi.mocked(platform).mockReturnValue('linux');
    vi.mocked(version).mockReturnValue('6.1');
    vi.mocked(arch).mockReturnValue('aarch64');
    expect(osPlatform()).toBe('linux');
    expect(osVersion()).toBe('6.1');
    expect(osArch()).toBe('aarch64');
  });

  it.each([
    { name: 'osPlatform', wrapper: osPlatform, plugin: platform },
    { name: 'osVersion', wrapper: osVersion, plugin: version },
    { name: 'osArch', wrapper: osArch, plugin: arch },
  ])('$name wraps a failure in an OsError', ({ wrapper, plugin }) => {
    vi.mocked(plugin).mockImplementation(() => {
      throw failure;
    });
    expect(wrapper).toThrow(OsError);
  });
});

describe('@tauri/process', () => {
  it('exits with the given code, 0 by default', async () => {
    vi.mocked(exit).mockResolvedValue(undefined);
    await processExit();
    await processExit(EXIT_CODE);
    expect(exit).toHaveBeenNthCalledWith(1, 0);
    expect(exit).toHaveBeenNthCalledWith(SECOND_CALL, EXIT_CODE);
  });

  it('relaunches the app', async () => {
    vi.mocked(relaunch).mockResolvedValue(undefined);
    await processRelaunch();
    expect(relaunch).toHaveBeenCalledOnce();
  });

  it('wraps failures in a ProcessError', async () => {
    vi.mocked(exit).mockRejectedValue(failure);
    vi.mocked(relaunch).mockRejectedValue(failure);
    await expect(processExit(EXIT_CODE)).rejects.toMatchObject({ name: 'ProcessError', cause: failure });
    await expect(processRelaunch()).rejects.toBeInstanceOf(ProcessError);
  });
});
