import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockListen, mockEmit } from '../../setup.js';
import { eventListen, eventEmit, EventError } from '@tauri/event';

describe('tauri/event', () => {
	beforeEach(() => {
		// setup.js's afterEach mockReset() wipes vi.fn() implementations:
		// re-establish the plugin mock default (listen returns an unlisten fn).
		mockListen.mockImplementation(() => vi.fn());
	});

	describe('eventListen', () => {
		it('registers the handler for the event and returns an unlisten function', async () => {
			const handler = vi.fn();

			const unlisten = await eventListen('assets:progress', handler);

			expect(mockListen).toHaveBeenCalledTimes(1);
			expect(mockListen).toHaveBeenCalledWith('assets:progress', handler);
			expect(typeof unlisten).toBe('function');
		});

		it('returns the exact unlisten function produced by the plugin mock', async () => {
			const unlisten = await eventListen('evt', vi.fn());

			expect(mockListen.mock.results[0]?.value).toBe(unlisten);
		});

		it('wraps a failed registration into an EventError preserving the cause', async () => {
			const original = new Error('listen refused');
			mockListen.mockRejectedValueOnce(original);

			const err = await eventListen('assets:progress', vi.fn()).then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(EventError);
			expect((err as EventError).name).toBe('EventError');
			expect((err as EventError).message).toBe('eventListen: failed for "assets:progress"');
			expect((err as EventError).cause).toBe(original);
		});
	});

	describe('eventEmit', () => {
		it('emits the event with its payload', async () => {
			const payload = { step: 3 };

			await eventEmit('assets:progress', payload);

			expect(mockEmit).toHaveBeenCalledTimes(1);
			expect(mockEmit).toHaveBeenCalledWith('assets:progress', payload);
		});

		it('emits without payload when none is given', async () => {
			await eventEmit('ping');

			expect(mockEmit).toHaveBeenCalledWith('ping', undefined);
		});

		it('wraps a failed emit into an EventError preserving the cause', async () => {
			const original = new Error('emit refused');
			mockEmit.mockRejectedValueOnce(original);

			const err = await eventEmit('assets:progress', { x: 1 }).then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(EventError);
			expect((err as EventError).name).toBe('EventError');
			expect((err as EventError).message).toBe('eventEmit: failed for "assets:progress"');
			expect((err as EventError).cause).toBe(original);
		});
	});
});
