// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module tauri/fs
 * @description Thin wrapper around `@tauri-apps/plugin-fs`.
 * Provides typed error boundaries for filesystem operations on the device.
 */
import {
  readTextFile,
  writeTextFile,
  writeFile,
  readFile,
  exists,
  remove,
  mkdir,
  readDir,
} from '@tauri-apps/plugin-fs';

export { BaseDirectory } from '@tauri-apps/plugin-fs';

/**
 * Typed error thrown by any `tauri/fs` wrapper function.
 */
export class FsError extends Error {
  override cause: unknown;
  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
    this.name = 'FsError';
  }
}

/**
 * Reads a text file.
 *
 * @param path - Path to the file
 * @param options
 * @returns File contents
 */
export async function fsReadText(path: string, options?: import('@tauri-apps/plugin-fs').ReadFileOptions): Promise<string> {
  try {
    return await readTextFile(path, options);
  } catch (err) {
    throw new FsError(`fsReadText: failed for "${path}"`, err);
  }
}

/**
 * Writes a text file.
 *
 * @param path - Path to the file
 * @param contents - Text content to write
 * @param options
 */
export async function fsWriteText(path: string, contents: string, options?: import('@tauri-apps/plugin-fs').WriteFileOptions) {
  try {
    await writeTextFile(path, contents, options);
  } catch (err) {
    throw new FsError(`fsWriteText: failed for "${path}"`, err);
  }
}

/**
 * Writes binary data to a file.
 *
 * @param path - Path to the file
 * @param data - Binary content to write
 * @param options
 */
export async function fsWriteFile(path: string, data: Uint8Array, options?: import('@tauri-apps/plugin-fs').WriteFileOptions) {
  try {
    await writeFile(path, data, options);
  } catch (err) {
    throw new FsError(`fsWriteFile: failed for "${path}"`, err);
  }
}

/**
 * Checks whether a file or directory exists.
 *
 * @param path - Path to the file or directory
 * @param options
 */
export async function fsExists(path: string, options?: import('@tauri-apps/plugin-fs').ExistsOptions): Promise<boolean> {
  try {
    return await exists(path, options);
  } catch (err) {
    throw new FsError(`fsExists: failed for "${path}"`, err);
  }
}

/**
 * Removes a file or directory.
 *
 * @param path - Path to the file or directory
 * @param options
 */
export async function fsRemove(path: string, options?: import('@tauri-apps/plugin-fs').RemoveOptions): Promise<void> {
  try {
    await remove(path, options);
  } catch (err) {
    throw new FsError(`fsRemove: failed for "${path}"`, err);
  }
}

/**
 * Creates a directory.
 *
 * @param path - Path to the directory
 * @param options
 */
export async function fsMkdir(path: string, options?: import('@tauri-apps/plugin-fs').MkdirOptions): Promise<void> {
  try {
    await mkdir(path, options);
  } catch (err) {
    throw new FsError(`fsMkdir: failed for "${path}"`, err);
  }
}

/**
 * Lists the entries of a directory.
 *
 * @param path - Path to the directory
 * @param options
 */
export async function fsReadDir(path: string, options?: import('@tauri-apps/plugin-fs').ReadDirOptions): Promise<import('@tauri-apps/plugin-fs').DirEntry[]> {
  try {
    return await readDir(path, options);
  } catch (err) {
    throw new FsError(`fsReadDir: failed for "${path}"`, err);
  }
}

/**
 * Reads binary file contents.
 *
 * @param path - Path to the file
 * @param options
 * @returns File contents
 */
export async function fsReadFile(path: string, options?: import('@tauri-apps/plugin-fs').ReadFileOptions): Promise<Uint8Array> {
  try {
    return await readFile(path, options);
  } catch (err) {
    throw new FsError(`fsReadFile: failed for "${path}"`, err);
  }
}
