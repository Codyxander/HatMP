import { isTauri } from '@tauri-apps/api/core';
import { dialogOpen, dialogSave } from '@tauri/dialog';
import { fsReadText, fsWriteText } from '@tauri/fs';

const SAVE_FILE_EXTENSIONS = ['hatmp', 'txt', 'json'];
const DEFAULT_SAVE_FILENAME = 'hatmp-save.txt';

/**
 * Wires the export/import panel buttons to a native Tauri file dialog on
 * native, or Blob download / <input type="file"> on web.
 * Called once at startup when the panel exists in the DOM.
 */
export function initSaveExport(): void {
  const panel = document.getElementById('room-export');
  const textarea = document.getElementById('room-export-data');
  const btnLoad = document.getElementById('room-export-load');
  const btnLoadFile = document.getElementById('room-export-load-file');
  const btnExport = document.getElementById('room-export-file');
  const btnHide = document.getElementById('room-export-hide');

  if (!(panel instanceof HTMLDialogElement)) return;
  const dataField = textarea instanceof HTMLTextAreaElement ? textarea : null;

  btnHide?.addEventListener('click', () => {
    panel.close();
  });

  btnLoad?.addEventListener('click', () => {
    const data = dataField?.value.trim();
    if (!data) return;
    loadSaveData(data);
  });

  btnLoadFile?.addEventListener('click', () => {
    void (async () => {
      const data = isTauri() ? await loadFromNativeDialog() : await loadFromFileInput();
      if (data === null) return;
      if (dataField) dataField.value = data;
      loadSaveData(data);
    })();
  });

  btnExport?.addEventListener('click', () => {
    const data = dataField?.value.trim();
    if (!data) return;
    if (isTauri()) {
      void exportViaNativeDialog(data);
    } else {
      exportViaBrowserDownload(data);
    }
  });
}

async function loadFromNativeDialog(): Promise<string | null> {
  const path = await dialogOpen({
    title: 'Load a save file',
    filters: [{ name: 'HatMP save', extensions: SAVE_FILE_EXTENSIONS }],
    multiple: false,
  });
  // `multiple: false` above guarantees a single path, never string[].
  if (typeof path !== 'string') return null;
  return await fsReadText(path);
}

/**
 * Prompts the user for a file via a hidden `<input type="file">` and
 * resolves its text content, or `null` if no file was selected.
 */
export function loadFromFileInput(): Promise<string | null> {
  return new Promise<string | null>((resolvePromise) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = SAVE_FILE_EXTENSIONS.map((ext) => `.${ext}`).join(',');
    const readSelectedFile = async (): Promise<string | null> => {
      const file = input.files?.item(0);
      if (!file) return null;
      try {
        return await file.text();
      } catch {
        return null;
      }
    };
    input.addEventListener('change', () => {
      void (async () => {
        resolvePromise(await readSelectedFile());
      })();
    });
    input.click();
  });
}

async function exportViaNativeDialog(data: string): Promise<void> {
  const path = await dialogSave({
    title: 'Export your save file',
    defaultPath: DEFAULT_SAVE_FILENAME,
    filters: [{ name: 'HatMP save', extensions: SAVE_FILE_EXTENSIONS }],
  });
  if (!path) return;
  await fsWriteText(path, data);
}

/**
 * Triggers a browser download of `data` as a text file, via a Blob object
 * URL and a temporary, never-appended `<a download>` — clicking an
 * unattached anchor still fires the browser's save flow.
 */
export function exportViaBrowserDownload(data: string): void {
  const blob = new Blob([data], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = DEFAULT_SAVE_FILENAME;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Decodes and applies a save string exported from the game.
 * The actual decode logic lives in game-vars.js — this is the integration point.
 *
 * @param data Raw save string from the textarea or file
 */
function loadSaveData(data: string): void {
  const loadExportData = (globalThis as typeof globalThis & {
    loadExportData?: (saveData: string) => void;
  }).loadExportData;
  if (typeof loadExportData === 'function') {
    loadExportData(data);
  }
}
