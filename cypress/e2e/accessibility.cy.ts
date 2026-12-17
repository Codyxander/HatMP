import { AgeGatePage } from '../support/pages/AgeGatePage.ts';

describe('Accessibility smoke checks', () => {
  const ageGate = new AgeGatePage();

  // checkA11y (cypress-axe) fails the test on violations, but Sonar's S2699 does not recognise it as an assertion.
  it('has no critical or serious violations on the age gate', () => { // NOSONAR
    ageGate.visit();
    // Audits the gate once it is displayed, not a page still loading.
    ageGate.dialog.should('be.visible');
    cy.injectAxe();
    cy.checkA11y(undefined, {
      includedImpacts: ['critical', 'serious'],
    });
  });
});
