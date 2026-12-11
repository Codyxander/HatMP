import { HomePage } from '../support/pages/HomePage.ts';

describe('Settings', () => {
  const home = new HomePage();

  beforeEach(() => {
    home.visit();
    home.confirmAge();
  });

  it('navigates between the home and settings views', () => {
    home.openSettings();
    home.settingsHeading.should('have.text', 'Settings');
    cy.focused().should('have.id', 'settings-heading');
    home.settingsView.should('be.visible');
    home.homeView.should('be.hidden');
    home.closeSettings();
    home.settingsView.should('be.hidden');
  });

  it('returns to the home view on Escape', () => {
    home.openSettings();
    cy.get('body').type('{esc}');
    cy.get('#home-view').should('be.visible');
    home.settingsView.should('be.hidden');
  });
});
