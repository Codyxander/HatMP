import { AgeGatePage } from '../support/pages/AgeGatePage.ts';

describe('Age gate', () => {
  const ageGate = new AgeGatePage();

  beforeEach(() => {
    ageGate.visit();
  });

  it('blocks the app behind a modal dialog until age is confirmed', () => {
    cy.get('dialog[open]').should('be.visible');
    cy.contains('h1, h2, h3', 'Age Verification').should('be.visible');
    ageGate.adultButton.should('be.visible').and('be.focused');
  });

  it('does not close on Escape', () => {
    cy.focused().type('{esc}');
    ageGate.dialog.should('be.visible').and('have.attr', 'open');
    cy.get('#home-view').should('not.be.visible');
  });

  it('reveals the home page once age is confirmed', () => {
    ageGate.confirmAdult();
    ageGate.dialog.should('not.be.visible');
    cy.get('#home-view').should('be.visible');
    cy.focused().should('have.attr', 'id', 'main-content');
  });

  it('shows the quit fallback screen instead of the app for a minor', () => {
    // Same guard as game.cy.ts: age-gate.ts calls window.close() for a minor.
    let closeWindow!: sinon.SinonStub;
    cy.visit('/', {
      onBeforeLoad(win) {
        closeWindow = cy.stub(win, 'close');
      },
    });

    ageGate.minorButton.click();
    cy.get('.age-gate-fallback-message').should('exist').and('be.focused');
    ageGate.dialog.should('be.visible');
    cy.get('#home-view').should('not.be.visible');
    cy.wrap(null).should(() => expect(closeWindow).to.have.been.calledOnce);
  });
});
