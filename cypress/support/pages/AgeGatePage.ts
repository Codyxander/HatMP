// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/// <reference types="cypress" />

/** The age-verification gate (`#age-gate`), the first screen of the app. */
export class AgeGatePage {
  visit(): void {
    cy.visit('/');
  }

  get dialog(): Cypress.Chainable<JQuery<HTMLDialogElement>> {
    return cy.get<HTMLDialogElement>('#age-gate');
  }

  get heading(): Cypress.Chainable<JQuery<HTMLElement>> {
    return cy.get('#age-gate-heading');
  }

  get adultButton(): Cypress.Chainable<JQuery<HTMLButtonElement>> {
    return cy.get<HTMLButtonElement>('#age-gate-adult');
  }

  get minorButton(): Cypress.Chainable<JQuery<HTMLButtonElement>> {
    return cy.get<HTMLButtonElement>('#age-gate-minor');
  }

  confirmAdult(): void {
    this.adultButton.click();
  }
}
