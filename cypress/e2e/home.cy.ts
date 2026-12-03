// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

import { HomePage } from '../support/pages/HomePage.ts';

/**
 * Home page flows driven by the TypeScript app. The game interface reached
 * through the Play button is the legacy engine (src/js): out of E2E scope,
 * its behaviour is only asserted indirectly (Play enabled, game still hidden).
 */
describe('Home page', () => {
  const home = new HomePage();

  beforeEach(() => {
    home.visit();
    home.confirmAge();
  });

  it('displays the title and the authorization notices', () => {
    cy.title().should('eq', 'HatMP');
    home.homeHeading.should('have.text', 'HatMP').and('be.visible');
    cy.get('#authorization-message').should('be.visible').and('not.be.empty');
    cy.get('#modifications-message').should('be.visible').and('not.be.empty');
  });

  it('enables Play once the engine scripts are loaded', () => {
    home.awaitPlayEnabled();
  });

  it('keeps the game interface hidden until Play is pressed', () => {
    home.awaitPlayEnabled();
    cy.get('#game').should('be.hidden');
    home.playButton.should('have.text', 'Play');
  });

  it('opens the settings view from the gear button', () => {
    home.openSettings();
    home.settingsHeading.should('have.text', 'Settings').and('be.focused');
    home.homeView.should('not.be.visible');
    home.closeSettings();
    home.homeView.should('be.visible').and('not.be.hidden');
  });
});
