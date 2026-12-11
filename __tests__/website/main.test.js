// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function renderFixture() {
  const title = document.createElement('h1');
  title.id = 'download-title';

  const button = document.createElement('a');
  button.id = 'primary-download';
  button.hidden = true;
  for (const id of ['primary-label', 'primary-meta']) {
    const span = document.createElement('span');
    span.id = id;
    button.append(span);
  }

  const unsupported = document.createElement('p');
  unsupported.id = 'unsupported';
  unsupported.hidden = true;

  const list = document.createElement('ul');
  for (const [file, label] of [
    ['HatMP-windows-x64-setup.exe', 'Windows'],
    ['HatMP-android-arm64.apk', 'Android'],
    ['HatMP-linux-x64.AppImage', 'AppImage'],
    ['HatMP-linux-x64.deb', 'Deb'],
    ['HatMP-linux-x64.rpm', 'RPM'],
  ]) {
    const item = document.createElement('li');
    item.dataset.file = file;
    item.textContent = label ?? '';
    list.append(item);
  }

  document.body.replaceChildren(title, button, unsupported, list);
}

/** @param {string} platform @param {any} [fetchImplementation] */
async function loadPortal(platform, fetchImplementation = vi.fn().mockResolvedValue({ ok: false })) {
  renderFixture();
  vi.resetModules();
  vi.stubGlobal('navigator', { userAgentData: { platform }, userAgent: '' });
  vi.stubGlobal('fetch', fetchImplementation);
  await import('../../website/main.js');
  return {
    title: /** @type {HTMLElement} */ (document.querySelector('#download-title')),
    button: /** @type {HTMLAnchorElement} */ (document.querySelector('#primary-download')),
    label: /** @type {HTMLElement} */ (document.querySelector('#primary-label')),
    meta: /** @type {HTMLElement} */ (document.querySelector('#primary-meta')),
    unsupported: /** @type {HTMLElement} */ (document.querySelector('#unsupported')),
    fetch: fetchImplementation,
  };
}

describe('website/main portal entry point', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['Windows', 'Download for Windows', '.exe', 'HatMP-windows-x64-setup.exe'],
    ['Android', 'Download for Android', '.apk', 'HatMP-android-arm64.apk'],
    ['Linux', 'Download for Linux', '.AppImage', 'HatMP-linux-x64.AppImage'],
  ])('renders the primary %s download and keeps other options', /** @param {string} uaPlatform @param {string} label @param {string} extension @param {string} filename */ async (uaPlatform, label, extension, filename) => {
    const ui = await loadPortal(uaPlatform);

    expect(ui.title.textContent).toBe('Other platforms:');
    expect(ui.label.textContent).toBe(label);
    expect(ui.button.hidden).toBe(false);
    expect(ui.button.getAttribute('href')).toBe(
      `https://github.com/Codyxander/HatMP/releases/latest/download/${filename}`,
    );
    expect(ui.meta.textContent).toBe(extension);
    expect(document.querySelector(`[data-file="${filename}"]`)).toBeNull();
    expect(document.querySelectorAll('[data-file]')).toHaveLength(4);
    expect(ui.unsupported.hidden).toBe(true);
    expect(ui.fetch).toHaveBeenCalledOnce();
    expect(ui.fetch).toHaveBeenCalledWith(
      'https://api.github.com/repos/Codyxander/HatMP/releases/latest',
      { headers: { Accept: 'application/vnd.github+json' } },
    );
  });

  it('uses the release tag without a leading v in the primary metadata', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ tag_name: 'v1.2.3' }) });
    const ui = await loadPortal('Windows', fetch);

    expect(ui.meta.textContent).toBe('Version 1.2.3 · .exe');
  });

  it('keeps the platform download working when the release request fails', async () => {
    const ui = await loadPortal('Android', vi.fn().mockResolvedValue({ ok: false }));

    expect(ui.button.hidden).toBe(false);
    expect(ui.meta.textContent).toBe('.apk');
  });

  it('keeps the platform download working when offline', async () => {
    const ui = await loadPortal('Linux', vi.fn().mockRejectedValue(new Error('offline')));

    expect(ui.button.hidden).toBe(false);
    expect(ui.meta.textContent).toBe('.AppImage');
  });

  it('ignores a successful response without a string tag', async () => {
    const ui = await loadPortal('Windows', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ tag_name: 17 }) }));

    expect(ui.meta.textContent).toBe('.exe');
  });

  it.each(['macOS', 'Chrome OS', 'unknown'])('shows unsupported UI for %s without requesting GitHub', /** @param {string} platform */ async (platform) => {
    const fetch = vi.fn();
    const ui = await loadPortal(platform, fetch);

    expect(ui.title.textContent).toBe('Download:');
    expect(ui.button.hidden).toBe(true);
    expect(ui.unsupported.hidden).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect(document.querySelectorAll('[data-file]')).toHaveLength(5);
  });
});
