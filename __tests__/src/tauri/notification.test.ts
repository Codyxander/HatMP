import { describe, it, expect } from 'vitest';
import {
	mockSendNotification,
	mockIsPermissionGranted,
	mockRequestPermission,
} from '../../setup.js';
import {
	notificationSend,
	notificationIsPermissionGranted,
	notificationRequestPermission,
	NotificationError,
} from '@tauri/notification';

describe('tauri/notification', () => {
	describe('notificationSend', () => {
		it('sends the notification options synchronously', () => {
			const options = { title: 'Hello', body: 'World' };

			const result = notificationSend(options);

			expect(result).toBeUndefined();
			expect(mockSendNotification).toHaveBeenCalledTimes(1);
			expect(mockSendNotification).toHaveBeenCalledWith(options);
		});

		it('wraps a plugin failure into a NotificationError preserving the cause', () => {
			const original = new Error('no notification channel');
			mockSendNotification.mockImplementationOnce(() => {
				throw original;
			});

			try {
				notificationSend({ title: 'x' });
				expect.unreachable('should have thrown');
			} catch (err) {
				const notifErr = err as NotificationError;
				expect(notifErr).toBeInstanceOf(NotificationError);
				expect(notifErr.name).toBe('NotificationError');
				expect(notifErr.message).toBe('notificationSend: failed');
				expect(notifErr.cause).toBe(original);
			}
		});
	});

	describe('notificationIsPermissionGranted', () => {
		it('returns true when permission is already granted', async () => {
			mockIsPermissionGranted.mockResolvedValueOnce(true);

			const result = await notificationIsPermissionGranted();

			expect(mockIsPermissionGranted).toHaveBeenCalledTimes(1);
			expect(result).toBe(true);
		});

		it('returns false when permission is not granted', async () => {
			mockIsPermissionGranted.mockResolvedValueOnce(false);

			expect(await notificationIsPermissionGranted()).toBe(false);
		});

		it('wraps a failed check into a NotificationError preserving the cause', async () => {
			const original = new Error('permission check failed');
			mockIsPermissionGranted.mockRejectedValueOnce(original);

			const err = await notificationIsPermissionGranted().then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(NotificationError);
			expect((err as NotificationError).name).toBe('NotificationError');
			expect((err as NotificationError).message).toBe('notificationIsPermissionGranted: failed');
			expect((err as NotificationError).cause).toBe(original);
		});
	});

	describe('notificationRequestPermission', () => {
		it('returns the permission status after the prompt', async () => {
			mockRequestPermission.mockResolvedValueOnce('granted');

			const result = await notificationRequestPermission();

			expect(mockRequestPermission).toHaveBeenCalledTimes(1);
			expect(result).toBe('granted');
		});

		it('returns "denied" when the user refuses', async () => {
			mockRequestPermission.mockResolvedValueOnce('denied');

			expect(await notificationRequestPermission()).toBe('denied');
		});

		it('wraps a failed prompt into a NotificationError preserving the cause', async () => {
			const original = new Error('prompt failed');
			mockRequestPermission.mockRejectedValueOnce(original);

			const err = await notificationRequestPermission().then(
				() => {
					throw new Error('expected the wrapped call to reject');
				},
				(e) => e,
			);

			expect(err).toBeInstanceOf(NotificationError);
			expect((err as NotificationError).name).toBe('NotificationError');
			expect((err as NotificationError).message).toBe('notificationRequestPermission: failed');
			expect((err as NotificationError).cause).toBe(original);
		});
	});
});
