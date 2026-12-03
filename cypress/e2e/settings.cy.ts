// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { HomePage } from '../support/pages/HomePage.ts';

describe('Settings', () => {
  const home = new HomePage();

  beforeEach(() => {
    home.visit();
    home.confirmAge();
  });

  it('navigates between the home and settings views', () => {
    home.openSettings();
    home.settingsHeading.should('have.text', 'Settings').and('be.focused');
    home.settingsView.should('be.visible');
    home.homeView.should('be.hidden');
    home.closeSettings();
    home.settingsView.should('be.hidden');
  });

  it('returns to the home view on Escape', () => {
    home.openSettings();
    cy.get('body').type('{esc}');
    home.homeView.should('be.visible');
    home.settingsView.should('be.hidden');
  });

});
