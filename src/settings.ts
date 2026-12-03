// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * @module settings
 * @description Toggles between the home view and the Settings view of index.html.
 */

/**
 * Wires the gear button, the back button and the Escape key to the two views.
 * Does nothing when one of the expected elements is missing from the page.
 * @param root Where to look the elements up and listen for the Escape key (the document by default).
 */
export function setupSettings(root: Pick<Document, 'getElementById' | 'addEventListener'> = document): void {
  const homeView = root.getElementById('home-view');
  const settingsView = root.getElementById('settings-view');
  const openButton = root.getElementById('settings-open');
  const backButton = root.getElementById('settings-back');
  const settingsHeading = root.getElementById('settings-heading');

  if (!homeView || !settingsView || !openButton || !backButton || !settingsHeading) return;

  const showSettings = (open: boolean): void => {
    settingsView.hidden = !open;
    homeView.hidden = open;
    (open ? settingsHeading : openButton).focus();
  };

  openButton.addEventListener('click', () => showSettings(true));
  backButton.addEventListener('click', () => showSettings(false));
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !settingsView.hidden) showSettings(false);
  });
}
