// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// E2E spec of the download portal (website/index.html + website/main.js).
//
// The portal is static and served by Wrangler, not by the Vite dev server: start it with
// `pnpm web:dev` (Wrangler's default address) before running this spec. The page is in
// English: no browser-language requirement.
const WEBSITE_URL = 'http://127.0.0.1:8787';
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const SLOW_RESPONSE_MS = 1000;
const NOT_A_STRING_TAG = 42;
const RELEASES_API = 'https://api.github.com/repos/Codyxander/HatMP/releases/latest';
const DOWNLOAD_BASE = 'https://github.com/Codyxander/HatMP/releases/latest/download';

const USER_AGENTS = {
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
  macos: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
};

const ALL_FILES = [
  'HatMP-windows-x64-setup.exe',
  'HatMP-android-arm64.apk',
  'HatMP-linux-x64.AppImage',
  'HatMP-linux-x64.deb',
  'HatMP-linux-x64.rpm',
];

/**
 * Opens the portal as a visitor with the given user agent. The browser under test (Electron/Chrome)
 * exposes User-Agent Client Hints, which main.js reads first: remove them so the user agent decides.
 */
/** @param {string} userAgent */
function visitAs(userAgent) {
  cy.visit('/', {
    onBeforeLoad(win) {
      Object.defineProperty(win.navigator, 'userAgent', { value: userAgent, configurable: true });
      Object.defineProperty(win.navigator, 'userAgentData', { value: undefined, configurable: true });
    },
  });
}

/** Answers the GitHub "latest release" call with a tag, so the version number is deterministic. */
/** @param {unknown} tag */
function stubRelease(tag) {
  cy.intercept('GET', RELEASES_API, { statusCode: HTTP_OK, body: { tag_name: tag } }).as('release');
}

/** The remaining entries of the list, by file name, once the primary platform's entry is removed. */
/** @param {string[]} files */
function expectListedFiles(files) {
  cy.get('.downloads li').should('have.length', files.length);
  files.forEach((file) => cy.get(`[data-file="${file}"]`).should('exist'));
}

describe('Download portal', { baseUrl: WEBSITE_URL }, () => {
  describe('page content', () => {
    beforeEach(() => {
      stubRelease('v1.0.0');
      visitAs(USER_AGENTS.windows);
    });

    it('has the portal title and the legal age warning', () => {
      cy.title().should('eq', 'HatMP download portal');
      cy.contains('h1', 'HatMP portal').should('be.visible');
      cy.get('[role="alert"]').should('contain.text', 'You must be of legal age');
    });

    it('credits the original developer and links to GitHub releases', () => {
      cy.get('#credits').should('contain.text', 'The original game was developed by FF5');
      cy.contains('a', 'All versions on GitHub').should('have.attr', 'href', 'https://github.com/Codyxander/HatMP/releases');
    });

    it('gives the logo an accessible name', () => {
      cy.get('img.logo').should('have.attr', 'alt', 'HatMP game logo').and('be.visible');
    });
  });

  describe('Windows visitor', () => {
    beforeEach(() => {
      stubRelease('v1.4.2');
      visitAs(USER_AGENTS.windows);
    });

    it('shows the primary download button with the latest version', () => {
      cy.get('#primary-download')
        .should('be.visible')
        .and('have.attr', 'href', `${DOWNLOAD_BASE}/HatMP-windows-x64-setup.exe`);
      cy.get('#primary-label').should('have.text', 'Download for Windows');
      cy.get('#primary-meta').should('have.text', 'Version 1.4.2 · .exe');
    });

    it('hides the unsupported note', () => {
      cy.get('#unsupported').should('not.be.visible');
    });

    it('lists only the other platforms, under a matching title', () => {
      cy.get('#download-title').should('have.text', 'Other platforms:');
      expectListedFiles(ALL_FILES.filter((file) => file !== 'HatMP-windows-x64-setup.exe'));
    });

    it('keeps the list accessible through its title', () => {
      cy.get('.downloads').should('have.attr', 'aria-labelledby', 'download-title');
    });

    it('links each remaining entry to its release asset', () => {
      cy.get('.downloads li').each(($item) => {
        const file = $item.attr('data-file');
        cy.wrap($item).find('a').should('have.attr', 'href', `${DOWNLOAD_BASE}/${file}`);
      });
    });
  });

  describe('Android visitor', () => {
    beforeEach(() => {
      stubRelease('v2.0.0');
      visitAs(USER_AGENTS.android);
    });

    it('offers the APK as the primary download', () => {
      cy.get('#primary-download').should('be.visible').and('have.attr', 'href', `${DOWNLOAD_BASE}/HatMP-android-arm64.apk`);
      cy.get('#primary-label').should('have.text', 'Download for Android');
      cy.get('#primary-meta').should('have.text', 'Version 2.0.0 · .apk');
    });

    it('removes the APK from the other platforms', () => {
      expectListedFiles(ALL_FILES.filter((file) => file !== 'HatMP-android-arm64.apk'));
    });
  });

  describe('Linux visitor', () => {
    beforeEach(() => {
      stubRelease('v3.1.0');
      visitAs(USER_AGENTS.linux);
    });

    it('offers the AppImage as the primary download', () => {
      cy.get('#primary-download').should('be.visible').and('have.attr', 'href', `${DOWNLOAD_BASE}/HatMP-linux-x64.AppImage`);
      cy.get('#primary-label').should('have.text', 'Download for Linux');
      cy.get('#primary-meta').should('have.text', 'Version 3.1.0 · .AppImage');
    });

    it('keeps the .deb and .rpm packages in the other platforms', () => {
      expectListedFiles(ALL_FILES.filter((file) => file !== 'HatMP-linux-x64.AppImage'));
    });
  });

  describe('unsupported visitor (macOS)', () => {
    beforeEach(() => {
      stubRelease('v1.0.0');
      visitAs(USER_AGENTS.macos);
    });

    it('shows the "not available" note and no primary button', () => {
      cy.get('#unsupported').should('be.visible').and('contain.text', 'HatMP is not available for your system');
      cy.get('#primary-download').should('not.be.visible');
    });

    it('titles the list "Download:" and keeps every file', () => {
      cy.get('#download-title').should('have.text', 'Download:');
      expectListedFiles(ALL_FILES);
    });

    it('does not call the GitHub API', () => {
      cy.get('#unsupported').should('be.visible');
      cy.get('@release.all').should('have.length', 0);
    });
  });

  describe('GitHub release lookup', () => {
    it('calls the GitHub releases API once with the JSON Accept header', () => {
      stubRelease('v1.0.0');
      visitAs(USER_AGENTS.windows);

      cy.wait('@release').its('request.headers').should('have.property', 'accept', 'application/vnd.github+json');
      cy.get('@release.all').should('have.length', 1);
    });

    it('strips only the leading "v" of the tag', () => {
      stubRelease('v10.2.0-beta.1');
      visitAs(USER_AGENTS.windows);

      cy.get('#primary-meta').should('have.text', 'Version 10.2.0-beta.1 · .exe');
    });

    it('accepts a tag without "v"', () => {
      stubRelease('5.0.0');
      visitAs(USER_AGENTS.windows);

      cy.get('#primary-meta').should('have.text', 'Version 5.0.0 · .exe');
    });

    it('shows only the file type while the version is still loading', () => {
      cy.intercept('GET', RELEASES_API, (req) => {
        req.reply({ delay: SLOW_RESPONSE_MS, statusCode: HTTP_OK, body: { tag_name: 'v9.9.9' } });
      }).as('release');
      visitAs(USER_AGENTS.windows);

      cy.get('#primary-meta').should('have.text', '.exe');
      cy.get('#primary-meta').should('have.text', 'Version 9.9.9 · .exe');
    });

    it('keeps a working button when the API answers an error', () => {
      cy.intercept('GET', RELEASES_API, { statusCode: HTTP_FORBIDDEN, body: { message: 'rate limit exceeded' } }).as('release');
      visitAs(USER_AGENTS.windows);

      cy.wait('@release');
      cy.get('#primary-download').should('be.visible').and('have.attr', 'href', `${DOWNLOAD_BASE}/HatMP-windows-x64-setup.exe`);
      cy.get('#primary-meta').should('have.text', '.exe');
    });

    it('keeps a working button when the visitor is offline', () => {
      cy.intercept('GET', RELEASES_API, { forceNetworkError: true }).as('release');
      visitAs(USER_AGENTS.windows);

      cy.get('#primary-download').should('be.visible');
      cy.get('#primary-meta').should('have.text', '.exe');
    });

    it('ignores a response whose tag is not a string', () => {
      stubRelease(NOT_A_STRING_TAG);
      visitAs(USER_AGENTS.windows);

      cy.wait('@release');
      cy.get('#primary-meta').should('have.text', '.exe');
    });
  });
});
