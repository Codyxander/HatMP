// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { mockIsTauri, mockOpen, mockSave, mockMessage, mockAsk, mockConfirm } from '../../setup.js';
import {
	dialogOpen,
	dialogSave,
	dialogMessage,
	dialogAsk,
	dialogConfirm,
	DialogError,
} from '@tauri/dialog';

// The setup file falls back to real jQuery under jsdom, which has no dialog
// plugin: override it with a controllable jQuery UI stub for these tests.
const jqueryStubs = vi.hoisted(() => ({
	$mock: vi.fn(),
}));
vi.mock('jquery', () => ({ default: jqueryStubs.$mock }));

/** Minimal jQuery UI dialog stub mimicking $(el).dialog(options | 'destroy'). */
function stubDialog() {
	let options: {
		title?: string;
		modal?: boolean;
		closeOnEscape?: boolean;
		buttons?: Record<string, () => void>;
		close?: () => void;
	} | undefined;
	let element: Element | undefined;
	const instance = {
		dialog: vi.fn((arg: string | Record<string, unknown>) => {
			if (arg === 'destroy') return;
			options = arg as typeof options;
			element = jqueryStubs.$mock.mock.calls.at(-1)?.[0] as Element;
		}),
	};
	jqueryStubs.$mock.mockImplementation(() => instance);
	return {
		instance,
		options: () => {
			if (!options) throw new Error('dialog() was never called with options');
			return options;
		},
		element: () => {
			if (!element) throw new Error('dialog element was never created');
			return element;
		},
		click: (label: string) => {
			const button = options?.buttons?.[label];
			if (!button) throw new Error(`no "${label}" button in dialog`);
			button();
		},
		closeX: () => {
			if (!options?.close) throw new Error('dialog has no close handler');
			options.close();
		},
	};
}

describe('tauri/dialog', () => {
	describe('dialogOpen / dialogSave (native file pickers, no web fallback)', () => {
		it('dialogOpen forwards options and returns the selection', async () => {
			mockOpen.mockResolvedValueOnce('C:/game/save.dat');

			const result = await dialogOpen({ multiple: false });

			expect(result).toBe('C:/game/save.dat');
			expect(mockOpen).toHaveBeenCalledWith({ multiple: false });
		});

		it('dialogOpen resolves to null when cancelled and forwards no options when omitted', async () => {
			mockOpen.mockResolvedValueOnce(null);

			const result = await dialogOpen();

			expect(result).toBeNull();
			expect(mockOpen).toHaveBeenCalledWith(undefined);
		});

		it('dialogOpen wraps a plugin failure into a DialogError preserving the cause', async () => {
			const original = new Error('picker failed');
			mockOpen.mockRejectedValueOnce(original);

			const err = await dialogOpen().then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(DialogError);
			expect((err as DialogError).name).toBe('DialogError');
			expect((err as DialogError).message).toBe('dialogOpen: failed');
			expect((err as DialogError).cause).toBe(original);
		});

		it('dialogSave forwards options and returns the chosen path', async () => {
			mockSave.mockResolvedValueOnce('C:/game/out.dat');

			const result = await dialogSave({ title: 'Save as' });

			expect(result).toBe('C:/game/out.dat');
			expect(mockSave).toHaveBeenCalledWith({ title: 'Save as' });
		});

		it('dialogSave resolves to null when cancelled', async () => {
			mockSave.mockResolvedValueOnce(null);

			expect(await dialogSave()).toBeNull();
		});

		it('dialogSave wraps a plugin failure into a DialogError preserving the cause', async () => {
			const original = new Error('picker failed');
			mockSave.mockRejectedValueOnce(original);

			const err = await dialogSave().then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(DialogError);
			expect((err as DialogError).name).toBe('DialogError');
			expect((err as DialogError).message).toBe('dialogSave: failed');
			expect((err as DialogError).cause).toBe(original);
		});
	});

	describe('dialogMessage', () => {
		it('shows a jQuery UI modal on web with a single OK button and never calls the plugin', async () => {
			const stub = stubDialog();
			const promise = dialogMessage('Hello', { title: 'Info' });

			// The promise only resolves once the user clicks a button
			stub.click('OK');
			await promise;

			expect(mockMessage).not.toHaveBeenCalled();
			const options = stub.options();
			expect(options.title).toBe('Info');
			expect(options.modal).toBe(true);
			expect(options.closeOnEscape).toBe(false);
			expect(Object.keys(options.buttons ?? {})).toEqual(['OK']);
			// The modal element is cleaned up once the button is clicked
			expect(stub.instance.dialog).toHaveBeenCalledWith('destroy');
			expect(document.body.contains(stub.element())).toBe(false);
		});

		it('resolves when the modal is dismissed via its close affordance', async () => {
			const stub = stubDialog();
			const promise = dialogMessage('Hello');

			stub.closeX();

			await expect(promise).resolves.toBeUndefined();
		});

		it('defaults the title to an empty string when options are omitted', async () => {
			const stub = stubDialog();
			const promise = dialogMessage('Hello');

			stub.click('OK');
			await promise;

			expect(stub.options().title).toBe('');
		});

		it('wraps a jQuery UI failure into a DialogError preserving the cause', async () => {
			const original = new Error('jquery-ui missing');
			jqueryStubs.$mock.mockImplementation(() => {
				throw original;
			});

			const err = await dialogMessage('Hello').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(DialogError);
			expect((err as DialogError).name).toBe('DialogError');
			expect((err as DialogError).message).toBe('dialogMessage: failed');
			expect((err as DialogError).cause).toBe(original);
		});

		it('routes through the plugin on native and skips the web modal', async () => {
			mockIsTauri.mockReturnValue(true);
			jqueryStubs.$mock.mockImplementation(() => {
				throw new Error('the web modal must not be used on native');
			});

			await dialogMessage('Hello', { kind: 'info' });

			expect(mockMessage).toHaveBeenCalledWith('Hello', { kind: 'info' });
		});

		it('wraps a plugin failure on native into a DialogError preserving the cause', async () => {
			mockIsTauri.mockReturnValue(true);
			const original = new Error('plugin dialog failed');
			mockMessage.mockRejectedValueOnce(original);

			const err = await dialogMessage('Hello').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(DialogError);
			expect((err as DialogError).name).toBe('DialogError');
			expect((err as DialogError).message).toBe('dialogMessage: failed');
			expect((err as DialogError).cause).toBe(original);
		});
	});

	describe('dialogAsk', () => {
		it('shows Yes/No buttons on web and resolves true when Yes is clicked', async () => {
			const stub = stubDialog();
			const promise = dialogAsk('Continue?', { title: 'Confirm' });

			stub.click('Yes');

			await expect(promise).resolves.toBe(true);
			expect(mockAsk).not.toHaveBeenCalled();
			expect(stub.options().title).toBe('Confirm');
			expect(Object.keys(stub.options().buttons ?? {})).toEqual(['Yes', 'No']);
		});

		it('resolves false when No is clicked', async () => {
			const stub = stubDialog();
			const promise = dialogAsk('Continue?');

			stub.click('No');

			await expect(promise).resolves.toBe(false);
		});

		it('resolves false (the last button value) when dismissed via the close affordance', async () => {
			const stub = stubDialog();
			const promise = dialogAsk('Continue?');

			stub.closeX();

			await expect(promise).resolves.toBe(false);
		});

		it('wraps a jQuery UI failure into a DialogError', async () => {
			jqueryStubs.$mock.mockImplementation(() => {
				throw new Error('jquery-ui missing');
			});

			const err = await dialogAsk('Continue?').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(DialogError);
			expect((err as DialogError).message).toBe('dialogAsk: failed');
		});

		it('routes through the plugin on native', async () => {
			mockIsTauri.mockReturnValue(true);
			mockAsk.mockResolvedValueOnce(true);

			const result = await dialogAsk('Continue?', { okLabel: 'Yes' });

			expect(result).toBe(true);
			expect(mockAsk).toHaveBeenCalledWith('Continue?', { okLabel: 'Yes' });
		});

		it('wraps a plugin failure on native into a DialogError', async () => {
			mockIsTauri.mockReturnValue(true);
			mockAsk.mockRejectedValueOnce(new Error('plugin failed'));

			await expect(dialogAsk('Continue?')).rejects.toThrow(DialogError);
		});
	});

	describe('dialogConfirm', () => {
		it('shows OK/Cancel buttons on web and resolves true when OK is clicked', async () => {
			const stub = stubDialog();
			const promise = dialogConfirm('Proceed?', { title: 'Are you sure' });

			stub.click('OK');

			await expect(promise).resolves.toBe(true);
			expect(mockConfirm).not.toHaveBeenCalled();
			expect(stub.options().title).toBe('Are you sure');
			expect(Object.keys(stub.options().buttons ?? {})).toEqual(['OK', 'Cancel']);
		});

		it('resolves false when Cancel is clicked', async () => {
			const stub = stubDialog();
			const promise = dialogConfirm('Proceed?');

			stub.click('Cancel');

			await expect(promise).resolves.toBe(false);
		});

		it('resolves false (the last button value) when dismissed via the close affordance', async () => {
			const stub = stubDialog();
			const promise = dialogConfirm('Proceed?');

			stub.closeX();

			await expect(promise).resolves.toBe(false);
		});

		it('wraps a jQuery UI failure into a DialogError', async () => {
			jqueryStubs.$mock.mockImplementation(() => {
				throw new Error('jquery-ui missing');
			});

			const err = await dialogConfirm('Proceed?').then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(DialogError);
			expect((err as DialogError).message).toBe('dialogConfirm: failed');
		});

		it('routes through the plugin on native', async () => {
			mockIsTauri.mockReturnValue(true);
			mockConfirm.mockResolvedValueOnce(false);

			const result = await dialogConfirm('Proceed?', { cancelLabel: 'Nope' });

			expect(result).toBe(false);
			expect(mockConfirm).toHaveBeenCalledWith('Proceed?', { cancelLabel: 'Nope' });
		});

		it('wraps a plugin failure on native into a DialogError', async () => {
			mockIsTauri.mockReturnValue(true);
			mockConfirm.mockRejectedValueOnce(new Error('plugin failed'));

			await expect(dialogConfirm('Proceed?')).rejects.toThrow(DialogError);
		});
	});
});
