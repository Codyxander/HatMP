import { HomePage } from '../support/pages/HomePage.ts';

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
    home.playButton.should('be.enabled');
  });

  it('keeps the game interface hidden until Play is pressed', () => {
    home.awaitPlayEnabled();
    // `#game` is a <div>: jQuery reports it as enabled, only `disabled` is meaningful.
    cy.get('#game').should('be.hidden').and('not.be.disabled');
    home.playButton.should('have.text', 'Play');
  });

  it('opens the settings view from the gear button', () => {
    home.openSettings();
    home.settingsHeading.should('have.text', 'Settings');
    cy.focused().should('have.id', 'settings-heading');
    home.homeView.should('not.be.visible');
    home.closeSettings();
    home.homeView.should('be.visible').and('not.be.hidden');
  });
});
