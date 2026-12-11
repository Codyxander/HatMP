import { describe, it, expect, beforeEach } from 'vitest';
import { mockPlatform, mockVersion, mockArch } from '../../setup.js';
import { osPlatform, osVersion, osArch, OsError } from '@tauri/os';

describe('tauri/os', () => {
	beforeEach(() => {
		// setup.js's afterEach mockReset() wipes vi.fn() implementations:
		// re-establish the plugin mock defaults on every test.
		mockPlatform.mockReturnValue('windows');
		mockVersion.mockReturnValue('10.0.0');
		mockArch.mockReturnValue('x86_64');
	});

	it('osPlatform returns the platform identifier', () => {
		expect(osPlatform()).toBe('windows');
		expect(mockPlatform).toHaveBeenCalledTimes(1);
		expect(mockPlatform).toHaveBeenCalledWith();

		mockPlatform.mockReturnValueOnce('linux');
		expect(osPlatform()).toBe('linux');
	});

	it('osVersion returns the OS version string', () => {
		expect(osVersion()).toBe('10.0.0');
		expect(mockVersion).toHaveBeenCalledTimes(1);
		expect(mockVersion).toHaveBeenCalledWith();

		mockVersion.mockReturnValueOnce('11.0.0');
		expect(osVersion()).toBe('11.0.0');
	});

	it('osArch returns the CPU architecture', () => {
		expect(osArch()).toBe('x86_64');
		expect(mockArch).toHaveBeenCalledTimes(1);
		expect(mockArch).toHaveBeenCalledWith();

		mockArch.mockReturnValueOnce('aarch64');
		expect(osArch()).toBe('aarch64');
	});

	it('wraps a failing platform() call into an OsError preserving the cause', () => {
		const original = new Error('unsupported platform');
		mockPlatform.mockImplementationOnce(() => {
			throw original;
		});

		try {
			osPlatform();
			expect.unreachable('should have thrown');
		} catch (err) {
			const osErr = err as OsError;
			expect(osErr).toBeInstanceOf(OsError);
			expect(osErr.name).toBe('OsError');
			expect(osErr.message).toBe('osPlatform: failed');
			expect(osErr.cause).toBe(original);
		}
	});

	it('wraps a failing version() call into an OsError preserving the cause', () => {
		const original = new Error('no version');
		mockVersion.mockImplementationOnce(() => {
			throw original;
		});

		try {
			osVersion();
			expect.unreachable('should have thrown');
		} catch (err) {
			const osErr = err as OsError;
			expect(osErr).toBeInstanceOf(OsError);
			expect(osErr.name).toBe('OsError');
			expect(osErr.message).toBe('osVersion: failed');
			expect(osErr.cause).toBe(original);
		}
	});

	it('wraps a failing arch() call into an OsError preserving the cause', () => {
		const original = new Error('no arch');
		mockArch.mockImplementationOnce(() => {
			throw original;
		});

		try {
			osArch();
			expect.unreachable('should have thrown');
		} catch (err) {
			const osErr = err as OsError;
			expect(osErr).toBeInstanceOf(OsError);
			expect(osErr.name).toBe('OsError');
			expect(osErr.message).toBe('osArch: failed');
			expect(osErr.cause).toBe(original);
		}
	});
});
