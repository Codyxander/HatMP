import { AgeGatePage } from '../support/pages/AgeGatePage.ts';
import { HomePage } from '../support/pages/HomePage.ts';

describe('HatMP game entry point', () => {
  const ageGate = new AgeGatePage();
  const home = new HomePage();

  beforeEach(() => {
    cy.intercept('GET', 'https://api.github.com/repos/Codyxander/HatMP/releases/latest', {
      statusCode: 404,
      body: {},
    });
    ageGate.visit();
  });

  it('requires age confirmation before showing the game home and settings', () => {
    // `have.attr` with a name only yields the attribute value as the new subject: keep it last.
    ageGate.dialog.should('be.visible').and('have.attr', 'role', 'alertdialog').and('have.attr', 'open');
    ageGate.heading.should('contain.text', 'Age Verification');

    cy.get('body').type('{esc}');
    ageGate.dialog.should('be.visible').and('have.attr', 'open');

    ageGate.confirmAdult();
    ageGate.dialog.should('not.be.visible');
    cy.get('#main-content').should('be.focused');

    home.settingsView.should('not.be.visible');
    home.openSettings();
    home.settingsView.should('be.visible');
    home.homeView.should('not.be.visible');

    home.closeSettings();
    home.settingsView.should('not.be.visible');
    home.homeView.should('be.visible');
  });

  it('shows the minor fallback and attempts to close the browser tab', () => {
    let closeWindow!: sinon.SinonStub;
    cy.visit('/', {
      onBeforeLoad(win) {
        closeWindow = cy.stub(win, 'close');
      },
    });

    ageGate.minorButton.click();
    cy.get('#age-gate').should('contain.text', 'You must be an adult to play this game. Please close this window.');
    ageGate.adultButton.should('not.exist');
    ageGate.minorButton.should('not.exist');
    cy.wrap(null).should(() => expect(closeWindow).to.have.been.calledOnce);
  });
});
