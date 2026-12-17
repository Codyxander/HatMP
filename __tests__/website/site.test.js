import { describe, expect, it } from 'vitest';
import {
  DOWNLOADS,
  PLATFORM_NAMES,
  REPOSITORY,
  detectPlatform,
  downloadUrl,
} from '../../website/site.js';

describe('website/site helpers', () => {
  it('exports the release repository, downloads, and platform names', () => {
    expect(REPOSITORY).toBe('Codyxander/HatMP');
    expect(DOWNLOADS).toEqual({
      windows: [{ label: 'Windows (.exe)', file: 'HatMP-windows-x64-setup.exe' }],
      android: [{ label: 'Android (.apk)', file: 'HatMP-android-arm64.apk' }],
      linux: [
        { label: 'Linux (.AppImage)', file: 'HatMP-linux-x64.AppImage' },
        { label: 'Linux (.deb)', file: 'HatMP-linux-x64.deb' },
        { label: 'Linux (.rpm)', file: 'HatMP-linux-x64.rpm' },
      ],
    });
    expect(PLATFORM_NAMES).toEqual({ windows: 'Windows', android: 'Android', linux: 'Linux' });
  });

  it('builds latest-release asset links', () => {
    expect(downloadUrl('HatMP-linux-x64.AppImage')).toBe(
      'https://github.com/Codyxander/HatMP/releases/latest/download/HatMP-linux-x64.AppImage',
    );
  });

  it.each([
    [{ userAgentData: { platform: 'Windows' } }, 'windows'],
    [{ userAgentData: { platform: 'Android' } }, 'android'],
    [{ userAgentData: { platform: 'Linux' } }, 'linux'],
    [{ userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }, 'windows'],
    [{ userAgent: 'Mozilla/5.0 (Linux; Android 14)' }, 'android'],
    [{ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }, 'linux'],
    [{ userAgentData: { platform: 'Chrome OS' }, userAgent: 'Linux x86_64' }, null],
    [{ userAgent: 'CrOS x86_64 12345' }, null],
    [{ userAgent: 'Macintosh; Intel Mac OS X' }, null],
    [{}, null],
  ])('detects platform from %o', (navigatorInfo, expected) => {
    expect(detectPlatform(navigatorInfo)).toBe(expected);
  });
});
