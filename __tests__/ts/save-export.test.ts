// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isTauri } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { byId, mountHtml, polyfillDialog } from '../helpers/dom.ts';
import { exportViaBrowserDownload, initSaveExport, loadFromFileInput } from '../../src/ts/save-export.ts';

const loadExportData = vi.fn();

function mount(): HTMLTextAreaElement {
  mountHtml(`
    <dialog id="room-export" open>
      <textarea id="room-export-data"></textarea>
      <button id="room-export-load"></button>
      <button id="room-export-load-file"></button>
      <button id="room-export-file"></button>
      <button id="room-export-hide"></button>
    </dialog>`);
  return byId<HTMLTextAreaElement>('room-export-data');
}

/** Makes the next `<input type="file">` click "choose" a file, as the browser's picker would. */
function chooseFile(content: string | null): void {
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function click(this: HTMLInputElement) {
    const files = content === null ? [] : [{ text: () => Promise.resolve(content) }];
    Object.defineProperty(this, 'files', { value: { item: (index: number) => files[index] ?? null } });
    this.dispatchEvent(new Event('change'));
  });
}

beforeEach(() => {
  polyfillDialog();
  vi.stubGlobal('loadExportData', loadExportData);
  loadExportData.mockReset();
});

describe('initSaveExport wiring', () => {
  it('does nothing when the panel is not a dialog', () => {
    mountHtml('<div id="room-export"></div>');
    expect(() => initSaveExport()).not.toThrow();
  });

  it('closes the panel with the cancel button', () => {
    mount();
    initSaveExport();
    byId('room-export-hide').click();
    expect(byId<HTMLDialogElement>('room-export').open).toBe(false);
  });
});

describe('loading from the text box', () => {
  it('hands the trimmed text to the game', () => {
    const textarea = mount();
    initSaveExport();
    textarea.value = '  SAVEDATA \n';
    byId('room-export-load').click();
    expect(loadExportData).toHaveBeenCalledWith('SAVEDATA');
  });

  it('ignores an empty box', () => {
    mount();
    initSaveExport();
    byId('room-export-load').click();
    expect(loadExportData).not.toHaveBeenCalled();
  });

  it('does not fail when the game has not defined loadExportData', () => {
    const textarea = mount();
    vi.stubGlobal('loadExportData', undefined);
    initSaveExport();
    textarea.value = 'x';
    expect(() => byId('room-export-load').click()).not.toThrow();
  });
});

describe('loading from a file', () => {
  it('reads the file chosen in the browser and loads it', async () => {
    const textarea = mount();
    chooseFile('FILEDATA');
    initSaveExport();
    byId('room-export-load-file').click();
    await vi.waitFor(() => expect(loadExportData).toHaveBeenCalledWith('FILEDATA'));
    expect(textarea.value).toBe('FILEDATA');
  });

  it('loads nothing when no file is chosen', async () => {
    mount();
    chooseFile(null);
    initSaveExport();
    byId('room-export-load-file').click();
    await expect(loadFromFileInput()).resolves.toBeNull();
    expect(loadExportData).not.toHaveBeenCalled();
  });

  it('accepts the save extensions only', async () => {
    let accept = '';
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function click(this: HTMLInputElement) {
      accept = this.accept;
      this.dispatchEvent(new Event('change'));
    });
    await loadFromFileInput();
    expect(accept).toBe('.hatmp,.txt,.json');
  });

  it('returns null when the file cannot be read', async () => {
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function click(this: HTMLInputElement) {
      const broken = { text: () => Promise.reject(new Error('unreadable')) };
      Object.defineProperty(this, 'files', { value: { item: () => broken } });
      this.dispatchEvent(new Event('change'));
    });
    await expect(loadFromFileInput()).resolves.toBeNull();
  });

  it('uses the native dialog and the file system inside Tauri', async () => {
    const textarea = mount();
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(open).mockResolvedValue('/saves/a.hatmp');
    vi.mocked(readTextFile).mockResolvedValue('NATIVEDATA');
    initSaveExport();
    byId('room-export-load-file').click();
    await vi.waitFor(() => expect(loadExportData).toHaveBeenCalledWith('NATIVEDATA'));
    expect(textarea.value).toBe('NATIVEDATA');
    expect(readTextFile).toHaveBeenCalledWith('/saves/a.hatmp', undefined);
  });

  it('loads nothing when the native dialog is cancelled', async () => {
    mount();
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(open).mockResolvedValue(null);
    initSaveExport();
    byId('room-export-load-file').click();
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    expect(readTextFile).not.toHaveBeenCalled();
    expect(loadExportData).not.toHaveBeenCalled();
  });
});

describe('exporting', () => {
  it('downloads the trimmed text as a file in the browser', () => {
    const textarea = mount();
    const url = 'blob:save';
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => url), revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) {
      expect(this.href).toBe(url);
      expect(this.download).toBe('hatmp-save.txt');
    });
    initSaveExport();
    textarea.value = ' EXPORT ';
    byId('room-export-file').click();
    expect(click).toHaveBeenCalledOnce();
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0]?.[0] as Blob;
    expect(blob.type).toBe('text/plain');
    expect(blob.size).toBe('EXPORT'.length);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(url);
  });

  it('ignores an empty box', () => {
    mount();
    const download = vi.spyOn(HTMLAnchorElement.prototype, 'click');
    initSaveExport();
    byId('room-export-file').click();
    expect(download).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('writes the save where the player chose inside Tauri', async () => {
    const textarea = mount();
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(save).mockResolvedValue('/saves/out.txt');
    vi.mocked(writeTextFile).mockResolvedValue(undefined);
    initSaveExport();
    textarea.value = 'EXPORT';
    byId('room-export-file').click();
    await vi.waitFor(() => expect(writeTextFile).toHaveBeenCalledWith('/saves/out.txt', 'EXPORT', undefined));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: 'hatmp-save.txt' }));
  });

  it('writes nothing when the native dialog is cancelled', async () => {
    const textarea = mount();
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(save).mockResolvedValue(null);
    initSaveExport();
    textarea.value = 'EXPORT';
    byId('room-export-file').click();
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    expect(writeTextFile).not.toHaveBeenCalled();
  });

  it('exportViaBrowserDownload revokes the object URL it created', () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    exportViaBrowserDownload('data');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });
});
