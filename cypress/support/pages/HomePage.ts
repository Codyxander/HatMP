// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/// <reference types="cypress" />

import { AgeGatePage } from './AgeGatePage.ts';

/** The dev server serves a few hundred engine scripts one by one: far beyond Cypress's 4s default. */
const ENGINE_LOAD_TIMEOUT_MS = 30000;

/**
 * The home view and its Settings view (`#home-view` / `#settings-view`),
 * reached after the age gate is confirmed. Covers everything the TypeScript
 * app drives on the home page; the game interface that appears after pressing
 * Play belongs to the legacy engine and is out of the E2E scope.
 */
export class HomePage {
  readonly ageGate = new AgeGatePage();

  visit(): void {
    this.ageGate.visit();
  }

  /** Confirms the age gate; blocks until the app behind it is interactive. */
  confirmAge(): void {
    this.ageGate.confirmAdult();
    this.ageGate.dialog.should('not.be.visible');
  }

  get homeView(): Cypress.Chainable<JQuery<HTMLElement>> {
    return cy.get('#home-view');
  }

  get homeHeading(): Cypress.Chainable<JQuery<HTMLElement>> {
    return cy.get('#home-heading');
  }

  get playButton(): Cypress.Chainable<JQuery<HTMLButtonElement>> {
    return cy.get<HTMLButtonElement>('#play-game');
  }

  get settingsOpenButton(): Cypress.Chainable<JQuery<HTMLButtonElement>> {
    return cy.get<HTMLButtonElement>('#settings-open');
  }

  get settingsView(): Cypress.Chainable<JQuery<HTMLElement>> {
    return cy.get('#settings-view');
  }

  get settingsHeading(): Cypress.Chainable<JQuery<HTMLElement>> {
    return cy.get('#settings-heading');
  }

  get settingsBackButton(): Cypress.Chainable<JQuery<HTMLButtonElement>> {
    return cy.get<HTMLButtonElement>('#settings-back');
  }

  /**
   * The Play button is only enabled once every engine script (a few hundred,
   * served one by one by the dev server) has loaded: far beyond the 4s default.
   */
  awaitPlayEnabled(): void {
    cy.get('#play-game', { timeout: ENGINE_LOAD_TIMEOUT_MS }).should('not.be.disabled');
  }

  openSettings(): void {
    this.settingsOpenButton.click();
    this.settingsView.should('be.visible');
  }

  closeSettings(): void {
    this.settingsBackButton.click();
    this.homeView.should('be.visible');
  }
}
