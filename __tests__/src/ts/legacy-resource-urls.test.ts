// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const BASE = 'https://cdn.test/assets/';
/** A value the engine could pass by mistake to a media attribute: it must reach the DOM untouched. */
const NOT_A_STRING = 5;
/** Where the `src` accessors live: <video> and <audio> inherit theirs from HTMLMediaElement. */
const MEDIA_CONSTRUCTORS = [HTMLImageElement, HTMLSourceElement, HTMLMediaElement];

const resourceBaseUrl = vi.fn(() => Promise.resolve(BASE));

/** Fresh copy of the module: its `installed` flag is module state. */
async function loadModule() {
  vi.resetModules();
  vi.doMock('../../../src/ts/resource-loader.ts', () => ({ resourceBaseUrl }));
  return import('../../../src/ts/legacy-resource-urls.ts');
}

/** The module patches DOM prototypes for good: put every one back after each test. */
function snapshotDomPrototypes() {
  const innerHtml = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  const { insertAdjacentHTML, setAttribute } = Element.prototype;
  const srcDescriptors = MEDIA_CONSTRUCTORS.map((ctor) => [ctor, Object.getOwnPropertyDescriptor(ctor.prototype, 'src')] as const);

  return () => {
    if (innerHtml) Object.defineProperty(Element.prototype, 'innerHTML', innerHtml);
    Element.prototype.insertAdjacentHTML = insertAdjacentHTML;
    Element.prototype.setAttribute = setAttribute;
    srcDescriptors.forEach(([ctor, descriptor]) => {
      if (descriptor) Object.defineProperty(ctor.prototype, 'src', descriptor);
    });
  };
}

describe('installLegacyResourceUrls', () => {
  let restorePrototypes: () => void;

  beforeEach(() => {
    restorePrototypes = snapshotDomPrototypes();
    document.body.innerHTML = '';
    vi.stubEnv('DEV', false);
  });

  afterEach(() => {
    restorePrototypes();
    vi.doUnmock('../../../src/ts/resource-loader.ts');
  });

  it('does nothing on the dev server, which serves the relative paths itself', async () => {
    vi.stubEnv('DEV', true);
    const { installLegacyResourceUrls } = await loadModule();
    await installLegacyResourceUrls();
    expect(resourceBaseUrl).not.toHaveBeenCalled();

    const img = document.createElement('img');
    img.setAttribute('src', './images/a.png');
    expect(img.getAttribute('src')).toBe('./images/a.png');
  });

  it('installs only once', async () => {
    const { installLegacyResourceUrls } = await loadModule();
    await installLegacyResourceUrls();
    await installLegacyResourceUrls();
    expect(resourceBaseUrl).toHaveBeenCalledTimes(1);
  });

  describe('once installed', () => {
    beforeEach(async () => {
      const { installLegacyResourceUrls } = await loadModule();
      await installLegacyResourceUrls();
    });

    it('rewrites the media folders in innerHTML', () => {
      const div = document.createElement('div');
      div.innerHTML = '<img src="./images/a.png"><video src="./video/v.mp4"></video>';
      expect(div.querySelector('img')?.getAttribute('src')).toBe(`${BASE}images/a.png`);
      expect(div.querySelector('video')?.getAttribute('src')).toBe(`${BASE}video/v.mp4`);
    });

    it('leaves other URLs and non-string innerHTML values alone', () => {
      const div = document.createElement('div');
      div.innerHTML = '<img src="./assets/a.js">';
      expect(div.querySelector('img')?.getAttribute('src')).toBe('./assets/a.js');

      div.innerHTML = null as unknown as string;
      expect(div.innerHTML).toBe('');
    });

    it('still reads innerHTML back', () => {
      const div = document.createElement('div');
      div.innerHTML = '<b>x</b>';
      expect(div.innerHTML).toBe('<b>x</b>');
    });

    it('rewrites the media folders in insertAdjacentHTML', () => {
      const div = document.createElement('div');
      div.insertAdjacentHTML('beforeend', '<img src="./fonts/f.png">');
      expect(div.querySelector('img')?.getAttribute('src')).toBe(`${BASE}fonts/f.png`);
    });

    it.each(['src', 'poster', 'style'])('rewrites setAttribute("%s", ...)', (name) => {
      const el = document.createElement('div');
      el.setAttribute(name, 'background: url(./images/a.png)');
      expect(el.getAttribute(name)).toBe(`background: url(${BASE}images/a.png)`);
    });

    it('leaves the other attributes and non-string values alone', () => {
      const el = document.createElement('div');
      el.setAttribute('title', './images/a.png');
      expect(el.getAttribute('title')).toBe('./images/a.png');

      el.setAttribute('src', NOT_A_STRING as unknown as string);
      expect(el.getAttribute('src')).toBe(String(NOT_A_STRING));
    });

    it.each([
      ['img', HTMLImageElement],
      ['source', HTMLSourceElement],
      ['video', HTMLVideoElement],
      ['audio', HTMLAudioElement],
    ] as const)('rewrites the .src setter of <%s>', (tag, ctor) => {
      const el = document.createElement(tag);
      expect(el).toBeInstanceOf(ctor);
      (el as HTMLImageElement).src = './images/a.png';
      expect(el.getAttribute('src')).toBe(`${BASE}images/a.png`);
    });
  });

  it('rewrites the markup that was already in the page before the patches', async () => {
    document.body.innerHTML = `
      <img id="a" src="./images/a.png">
      <video id="v" poster="./images/p.png" src="./video/v.mp4"></video>
      <img id="x" src="https://elsewhere.test/x.png">
    `;

    const { installLegacyResourceUrls } = await loadModule();
    await installLegacyResourceUrls();

    expect(document.getElementById('a')?.getAttribute('src')).toBe(`${BASE}images/a.png`);
    expect(document.getElementById('v')?.getAttribute('poster')).toBe(`${BASE}images/p.png`);
    expect(document.getElementById('v')?.getAttribute('src')).toBe(`${BASE}video/v.mp4`);
    expect(document.getElementById('x')?.getAttribute('src')).toBe('https://elsewhere.test/x.png');
  });
});
