/// <reference types="cypress" />

/** The age-verification gate (`#age-gate`), the first screen of the app. */
export class AgeGatePage {
  visit(options?: Partial<Cypress.VisitOptions>): void {
    cy.visit('/', options);
    // index.html ships the dialog with `open`, so it is visible before main.ts has wired it:
    // wait for initAgeGate() to reopen it as a modal, or an early click would do nothing.
    cy.get<HTMLDialogElement>('#age-gate').should(($dialog) => {
      expect($dialog[0]?.matches(':modal')).to.eq(true);
    });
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
