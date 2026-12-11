// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
	initSaveExport,
	loadFromFileInput,
	exportViaBrowserDownload,
} from '@ts/save-export';
import { dialogOpen, dialogSave } from '@tauri/dialog';
import { fsReadText, fsWriteText } from '@tauri/fs';
import { mockIsTauri } from '../../setup.js';
import { installDialogPolyfill } from '../../helpers/dialog.ts';

/**
 * initSaveExport wires #room-export (a <dialog>) to native file dialogs on
 * Tauri, or a hidden <input type="file"> / Blob download on web. The decoded
 * save always lands in the global loadExportData() hook.
 */

installDialogPolyfill();

vi.mock('@tauri/dialog', () => ({
	dialogOpen: vi.fn(),
	dialogSave: vi.fn(),
}));
vi.mock('@tauri/fs', () => ({
	fsReadText: vi.fn(),
	fsWriteText: vi.fn(),
}));

let panel: HTMLDialogElement;
let dataField: HTMLTextAreaElement;
let btnLoad: HTMLButtonElement;
let btnLoadFile: HTMLButtonElement;
let btnExport: HTMLButtonElement;
let btnHide: HTMLButtonElement;
let loadExportData: ReturnType<typeof vi.fn>;

function buildDom(): void {
	panel = document.createElement('dialog');
	panel.id = 'room-export';

	dataField = document.createElement('textarea');
	dataField.id = 'room-export-data';
	btnLoad = document.createElement('button');
	btnLoad.id = 'room-export-load';
	btnLoadFile = document.createElement('button');
	btnLoadFile.id = 'room-export-load-file';
	btnExport = document.createElement('button');
	btnExport.id = 'room-export-file';
	btnHide = document.createElement('button');
	btnHide.id = 'room-export-hide';

	panel.append(dataField, btnLoad, btnLoadFile, btnExport, btnHide);
	document.body.appendChild(panel);
}

beforeEach(() => {
	buildDom();
	mockIsTauri.mockReturnValue(false);
	vi.mocked(dialogOpen).mockResolvedValue(null);
	vi.mocked(dialogSave).mockResolvedValue(null);
	vi.mocked(fsReadText).mockResolvedValue('');
	vi.mocked(fsWriteText).mockResolvedValue(undefined);

	loadExportData = vi.fn();
	(globalThis as Record<string, unknown>).loadExportData = loadExportData;
});

afterEach(() => {
	delete (globalThis as Record<string, unknown>).loadExportData;
	document.body.innerHTML = '';
});

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('initSaveExport — wiring', () => {
	it('is a no-op when the panel is missing', () => {
		document.body.innerHTML = '';
		expect(() => initSaveExport()).not.toThrow();
	});

	it('is a no-op when the panel is not a <dialog>', () => {
		const div = document.createElement('div');
		div.id = 'room-export';
		panel.replaceWith(div);
		expect(() => initSaveExport()).not.toThrow();
	});

	it('works without the optional buttons', () => {
		btnLoad.remove();
		btnLoadFile.remove();
		btnExport.remove();
		btnHide.remove();
		expect(() => initSaveExport()).not.toThrow();
	});
});

describe('hide button', () => {
	it('closes the panel', () => {
		initSaveExport();
		panel.showModal();
		btnHide.click();
		expect(panel.open).toBe(false);
	});
});

describe('load from textarea', () => {
	it('passes the trimmed textarea content to loadExportData', () => {
		initSaveExport();
		dataField.value = '  SAVE-DATA  ';
		btnLoad.click();
		expect(loadExportData).toHaveBeenCalledWith('SAVE-DATA');
	});

	it('does nothing on an empty textarea', () => {
		initSaveExport();
		dataField.value = '   ';
		btnLoad.click();
		expect(loadExportData).not.toHaveBeenCalled();
	});
});

describe('load from file — Tauri dialog', () => {
	it('opens a filtered dialog, reads the file and loads it', async () => {
		mockIsTauri.mockReturnValue(true);
		vi.mocked(dialogOpen).mockResolvedValue('/saves/game.hatmp');
		vi.mocked(fsReadText).mockResolvedValue('NATIVE-SAVE');

		initSaveExport();
		btnLoadFile.click();
		await flush();

		expect(dialogOpen).toHaveBeenCalledWith(
			expect.objectContaining({
				title: 'Load a save file',
				multiple: false,
				filters: [{ name: 'HatMP save', extensions: ['hatmp', 'txt', 'json'] }],
			})
		);
		expect(fsReadText).toHaveBeenCalledWith('/saves/game.hatmp');
		expect(dataField.value).toBe('NATIVE-SAVE');
		expect(loadExportData).toHaveBeenCalledWith('NATIVE-SAVE');
	});

	it('does nothing when the dialog is cancelled', async () => {
		mockIsTauri.mockReturnValue(true);
		vi.mocked(dialogOpen).mockResolvedValue(null);

		initSaveExport();
		btnLoadFile.click();
		await flush();

		expect(fsReadText).not.toHaveBeenCalled();
		expect(loadExportData).not.toHaveBeenCalled();
	});
});

describe('load from file — web file input', () => {
	/**
	 * Runs `start` while capturing the hidden <input type="file"> the module
	 * creates (it is never appended to the DOM, so it must be intercepted).
	 */
	async function captureFileInput(
		start: () => Promise<string | null> | void
	): Promise<{ input: HTMLInputElement; pending: Promise<string | null> | undefined }> {
		const originalCreate = document.createElement.bind(document);
		let captured: HTMLInputElement | undefined;
		const spy = vi
			.spyOn(document, 'createElement')
			.mockImplementation(((tag: string, options?: ElementCreationOptions) => {
				const element = originalCreate(tag, options);
				if (tag.toLowerCase() === 'input') captured = element as HTMLInputElement;
				return element;
			}) as typeof document.createElement);
		let pending: Promise<string | null> | undefined;
		try {
			pending = start() as Promise<string | null> | undefined;
			await flush(); // let the module attach its change listener
		} finally {
			spy.mockRestore();
		}
		if (!captured) throw new Error('the module did not create a file input');
		return { input: captured, pending };
	}

	function setFiles(input: HTMLInputElement, file: File): void {
		const files = Object.assign([file], { item: (index: number) => (index === 0 ? file : null) });
		Object.defineProperty(input, 'files', { value: files, configurable: true });
	}

	it('reads the selected file into the textarea and loads it', async () => {
		const { input } = await captureFileInput(() => {
			initSaveExport();
			btnLoadFile.click();
		});
		expect(input.type).toBe('file');
		expect(input.accept).toBe('.hatmp,.txt,.json');

		const file = new File(['WEB-SAVE'], 'save.txt', { type: 'text/plain' });
		setFiles(input, file);
		input.dispatchEvent(new Event('change'));
		await flush();

		expect(dataField.value).toBe('WEB-SAVE');
		expect(loadExportData).toHaveBeenCalledWith('WEB-SAVE');
	});

	it('resolves null when no file was selected', async () => {
		const { input, pending } = await captureFileInput(() => loadFromFileInput());
		input.dispatchEvent(new Event('change'));
		await expect(pending).resolves.toBeNull();
	});

	it('resolves null when reading the file throws', async () => {
		const { input, pending } = await captureFileInput(() => loadFromFileInput());
		const file = new File(['x'], 'save.txt', { type: 'text/plain' });
		Object.defineProperty(file, 'text', { value: () => Promise.reject(new Error('read error')) });
		setFiles(input, file);
		input.dispatchEvent(new Event('change'));
		await expect(pending).resolves.toBeNull();
	});
});

describe('export — Tauri dialog', () => {
	it('saves the textarea content through the native dialog', async () => {
		mockIsTauri.mockReturnValue(true);
		vi.mocked(dialogSave).mockResolvedValue('/saves/out.txt');

		initSaveExport();
		dataField.value = '  EXPORT-ME  ';
		btnExport.click();
		await flush();

		expect(dialogSave).toHaveBeenCalledWith(
			expect.objectContaining({
				title: 'Export your save file',
				defaultPath: 'hatmp-save.txt',
			})
		);
		expect(fsWriteText).toHaveBeenCalledWith('/saves/out.txt', 'EXPORT-ME');
	});

	it('does nothing when the dialog is cancelled', async () => {
		mockIsTauri.mockReturnValue(true);

		initSaveExport();
		dataField.value = 'EXPORT-ME';
		btnExport.click();
		await flush();

		expect(fsWriteText).not.toHaveBeenCalled();
	});

	it('does nothing on an empty textarea', async () => {
		mockIsTauri.mockReturnValue(true);
		initSaveExport();
		dataField.value = ' ';
		btnExport.click();
		await flush();
		expect(dialogSave).not.toHaveBeenCalled();
	});
});

describe('exportViaBrowserDownload', () => {
	it('downloads a hatmp-save.txt blob without appending an anchor', () => {
		const created = vi.fn(() => 'blob:mock-url');
		const revoked = vi.fn();
		Object.defineProperty(URL, 'createObjectURL', { value: created, configurable: true });
		Object.defineProperty(URL, 'revokeObjectURL', { value: revoked, configurable: true });
		const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

		exportViaBrowserDownload('DOWN-LOAD');

		expect(created).toHaveBeenCalledOnce();
		expect(clickSpy).toHaveBeenCalledOnce();
		expect(revoked).toHaveBeenCalledWith('blob:mock-url');
		const link = clickSpy.mock.instances[0] as HTMLAnchorElement;
		expect(link.download).toBe('hatmp-save.txt');
		expect(link.isConnected).toBe(false); // temporary, never-appended anchor
	});
});
