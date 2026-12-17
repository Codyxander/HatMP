import { describe, it, expect } from 'vitest';
import {
	mockReadTextFile,
	mockWriteTextFile,
	mockWriteFile,
	mockReadFile,
	mockExists,
	mockRemove,
	mockMkdir,
	mockReadDir,
	BaseDirectory,
} from '../../setup.js';
import {
	fsReadText,
	fsWriteText,
	fsWriteFile,
	fsReadFile,
	fsExists,
	fsRemove,
	fsMkdir,
	fsReadDir,
	BaseDirectory as ExportedBaseDirectory,
	FsError,
} from '@tauri/fs';

describe('tauri/fs', () => {
	it('re-exports the BaseDirectory enum from the plugin', () => {
		expect(ExportedBaseDirectory).toBe(BaseDirectory);
		expect(ExportedBaseDirectory.AppLocalData).toBe(15);
		expect(ExportedBaseDirectory.Download).toBe(7);
	});

	it('fsReadText reads a text file and forwards options', async () => {
		mockReadTextFile.mockResolvedValueOnce('file content');

		const content = await fsReadText('save.json');
		expect(content).toBe('file content');
		expect(mockReadTextFile).toHaveBeenCalledWith('save.json', undefined);

		const options = { baseDir: BaseDirectory.AppLocalData };
		await fsReadText('save.json', options);
		expect(mockReadTextFile).toHaveBeenLastCalledWith('save.json', options);
	});

	it('fsWriteText writes text and forwards options', async () => {
		const options = { baseDir: BaseDirectory.AppLocalData };

		await fsWriteText('save.json', '{"hp":10}', options);

		expect(mockWriteTextFile).toHaveBeenCalledWith('save.json', '{"hp":10}', options);
	});

	it('fsWriteFile writes binary data and forwards options', async () => {
		const data = new Uint8Array([1, 2, 3]);
		const options = { baseDir: BaseDirectory.AppLocalData };

		await fsWriteFile('pack.bin', data, options);

		expect(mockWriteFile).toHaveBeenCalledWith('pack.bin', data, options);
	});

	it('fsReadFile reads binary data and forwards options', async () => {
		const data = new Uint8Array([9, 8, 7]);
		mockReadFile.mockResolvedValueOnce(data);

		const result = await fsReadFile('pack.bin');

		expect(result).toBe(data);
		expect(mockReadFile).toHaveBeenCalledWith('pack.bin', undefined);
	});

	it('fsExists returns the plugin answer and forwards options', async () => {
		mockExists.mockResolvedValue(false);
		expect(await fsExists('missing.txt')).toBe(false);

		mockExists.mockResolvedValueOnce(true);
		expect(await fsExists('present.txt')).toBe(true);
		expect(mockExists).toHaveBeenLastCalledWith('present.txt', undefined);
	});

	it('fsRemove removes a file or directory and forwards options', async () => {
		const options = { recursive: true };

		await fsRemove('old-pack', options);

		expect(mockRemove).toHaveBeenCalledWith('old-pack', options);
	});

	it('fsMkdir creates a directory and forwards options', async () => {
		const options = { recursive: true };

		await fsMkdir('new-dir', options);

		expect(mockMkdir).toHaveBeenCalledWith('new-dir', options);
	});

	it('fsReadDir lists directory entries and forwards options', async () => {
		const entries = [{ name: 'a.txt', isFile: true, isDirectory: false, isSymlink: false }];
		mockReadDir.mockResolvedValueOnce(entries);

		const result = await fsReadDir('assets');

		expect(result).toEqual(entries);
		expect(mockReadDir).toHaveBeenCalledWith('assets', undefined);
	});

	it('wraps every failure into an FsError preserving the cause and naming the path', async () => {
		const original = new Error('io failure');
		const cases: Array<[() => Promise<unknown>, () => void, string]> = [
			[() => fsReadText('p.txt'), () => mockReadTextFile.mockRejectedValueOnce(original), 'fsReadText: failed for "p.txt"'],
			[() => fsWriteText('p.txt', 'x'), () => mockWriteTextFile.mockRejectedValueOnce(original), 'fsWriteText: failed for "p.txt"'],
			[() => fsWriteFile('p.bin', new Uint8Array()), () => mockWriteFile.mockRejectedValueOnce(original), 'fsWriteFile: failed for "p.bin"'],
			[() => fsReadFile('p.bin'), () => mockReadFile.mockRejectedValueOnce(original), 'fsReadFile: failed for "p.bin"'],
			[() => fsExists('p.txt'), () => mockExists.mockRejectedValueOnce(original), 'fsExists: failed for "p.txt"'],
			[() => fsRemove('p.txt'), () => mockRemove.mockRejectedValueOnce(original), 'fsRemove: failed for "p.txt"'],
			[() => fsMkdir('dir'), () => mockMkdir.mockRejectedValueOnce(original), 'fsMkdir: failed for "dir"'],
			[() => fsReadDir('dir'), () => mockReadDir.mockRejectedValueOnce(original), 'fsReadDir: failed for "dir"'],
		];

		for (const [call, setup, message] of cases) {
			setup();
			const err = await call().then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);
			expect(err).toBeInstanceOf(FsError);
			expect((err as FsError).name).toBe('FsError');
			expect((err as FsError).message).toBe(message);
			expect((err as FsError).cause).toBe(original);
		}
	});
});
