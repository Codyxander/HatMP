---
name: gen-test-e2e
description: "Use when generating Cypress or Playwright E2E tests."
license: Apache-2.0
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# E2E Test Generator (Cypress / Playwright)

**When to use**: Use when generating E2E tests (Cypress or Playwright, whichever the project uses) for a page or user flow. Analyzes components and interactions, generates tests in the project's E2E folder following the Page Object Model.

## Project context

HatMP uses both runners, each with its own folder, and all specs are TypeScript:

| Runner | Specs | Page objects | Command | Server |
| --- | --- | --- | --- | --- |
| Cypress (main) | `cypress/e2e/*.cy.ts` | `cypress/support/pages/` | `pnpm run test:e2e` | start `pnpm run dev` first |
| Cypress, download site | `cypress/e2e/website.cy.ts` | none | `pnpm run test:e2e:website` | start `pnpm run web:dev` in `worker/` first |
| Playwright (smoke test) | `playwright/e2e/*.spec.ts` | none yet | `pnpm run test:e2e:playwright` | started by its config |

Every game page starts behind the age gate: use `HomePage` / `AgeGatePage`. The game that opens after Play belongs to
the legacy engine, which CI does not have: keep it out of the specs. The existing page objects select by the stable
ids of `index.html` (`#play-game`): that is accepted here.

Detect the runner, TypeScript and Tauri from `package.json` and the config files.

**Pick the runner**: Cypress when `cypress` is installed, Playwright when `@playwright/test` is. If both are
installed, use the one that `pnpm run test:e2e` runs. If neither is installed, say so and propose the
minimal setup — ask first:

- Cypress: `pnpm add -D cypress`, then `pnpm exec cypress open` once to scaffold `cypress.config.*` and
  `cypress/support/`
- Playwright: `pnpm exec playwright init`, or `pnpm add -D @playwright/test` + a config

Then read:

- The runner config — never recreate it if it exists:
  - Cypress: `cypress.config.*` (`e2e.baseUrl`, `specPattern`, `supportFile`, viewport, retries, timeouts) and
    the support files (`cypress/support/e2e.*`, `commands.*`);
  - Playwright: `playwright.config.*` (`testDir`, `baseURL`, `webServer`, **project names** and per-project
    `testMatch`/`testIgnore`, timeouts, workers).
- The existing specs, page objects, custom commands and fixtures in `cypress/e2e/` — reuse them instead of
  duplicating a helper.
- `README.md` and the existing specs (file headers, typing rules, flows already covered).

## Workflow

1. Ask which page or user flow to test (or use the provided argument)
2. Read the relevant source files (components, routes, handlers) to understand the interactions
3. Identify the main flows to test:
    - Navigation and page loading
    - User actions (clicks, forms, inputs)
    - Visual states (errors, success, loading)
    - Critical flows (authentication, destructive actions, etc.)
4. Create the test file in the folder of the chosen runner, following the existing naming
5. Apply the Page Object Model if the page has more than 3 distinct interactions; extend an existing page
   object rather than duplicating it

## Common conventions

- TS when the project uses TypeScript and the existing specs are TS; in JS projects that type-check (`checkJs`), give
  JSDoc types where inference fails
- Test names in English (clear and actionable descriptions)
- Tests never call real third-party services (analytics, error reporting, payment, CDN): block them
  (Cypress `cy.intercept()`, Playwright `page.route()`) unless a support file or fixture already does
- Prefer accessible, stable selectors: role, label, visible text (take the value from the locale file when
  testing translations), then a dedicated test attribute; avoid styling classes and generated ids
- Wait on state (an assertion, a page-object `waitFor...()` helper), never on fixed timeouts

### Tauri projects

E2E usually runs against the Vite dev server in a browser, outside Tauri (`isTauri()` is false): native-only
flows (`invoke()`, plugins, updater) cannot be exercised there — cover them with unit tests that mock
`@tauri-apps/*` (see `gen-test`), and say so in your summary.

## Cypress

- Spec file: `cypress/e2e/<name>.cy.<js|ts>` (or the `specPattern` of the config)
- Page Object (if needed): `cypress/support/pages/<Name>Page.<js|ts>` (or the folder the project already uses);
  repeated multi-step actions can instead become custom commands in `cypress/support/commands.*`
- Selectors in order of priority:
    1. `cy.findByRole()` / `cy.findByLabelText()` when `@testing-library/cypress` is installed
    2. `cy.contains('<selector>', '<text>')` for visible content
    3. `cy.get('[data-cy="..."]')` (or the test attribute the project uses) for elements without semantic role
    4. Avoid: `cy.get('.class')` or `cy.get('#id')` (fragile)
- Never `cy.wait(<ms>)`: wait on an assertion (`.should('be.visible')`) or on an aliased request
  (`cy.intercept(...).as('save')` then `cy.wait('@save')`)
- Cypress commands are queued, not promises: do not `await` them, and read values with `.then()` / `.invoke()`
- Block third-party hosts once, in a `beforeEach` of `cypress/support/e2e.*`, rather than in every spec

```js
// cypress/support/pages/MyPage.js
export class MyPage {
    visit() {
        cy.visit('/my-route');
    }

    get myButton() {
        return cy.contains('button', 'My Button');
    }

    fillForm(value) {
        cy.get('[data-cy="my-field"]').clear().type(value);
        this.myButton.click();
    }
}
```

```js
// cypress/e2e/my-flow.cy.js
import { MyPage } from '../support/pages/MyPage.js';

describe('My user flow', () => {
    const myPage = new MyPage();

    beforeEach(() => {
        myPage.visit();
    });

    it('should display the page correctly', () => {
        cy.title().should('match', /Expected Title/);
        myPage.myButton.should('be.visible');
    });

    it('should handle user action successfully', () => {
        myPage.fillForm('test');
        cy.contains('Success').should('be.visible');
    });

    it('should show error on invalid input', () => {
        myPage.fillForm(' ');
        cy.get('[role="alert"]').should('contain.text', 'Required field');
    });
});
```

## Playwright

- Spec file: `playwright/e2e/<name>.spec.<js|ts>` (the `testDir` of the config)
- Page Object (if needed): `playwright/e2e/pages/<Name>Page.<js|ts>` (or the folder the project already uses)
- Imports: from the project's fixtures file when one exists, otherwise `import { test, expect } from '@playwright/test'`
- Selectors in order of priority: `getByRole()`, `getByLabel()`, `getByText()`,
  `locator('[data-testid="..."]')`; avoid `locator('.class')` or `locator('#id')`

```js
// playwright/e2e/pages/MyPage.js
export class MyPage {
    constructor(page) {
        this.page = page;
        this.myButton = page.getByRole('button', { name: 'My Button' });
        this.myField = page.getByLabel('My field');
    }

    async goto() {
        await this.page.goto('/my-route');
    }

    async fillForm(data) {
        await this.myField.fill(data.value);
        await this.myButton.click();
    }
}
```

```js
import { test, expect } from '@playwright/test'; // or the project's fixtures file
import { MyPage } from './pages/MyPage.js';

test.describe('My user flow', () => {
    let myPage;

    test.beforeEach(async ({ page }) => {
        myPage = new MyPage(page);
        await myPage.goto();
    });

    test('should display the page correctly', async ({ page }) => {
        await expect(page).toHaveTitle(/Expected Title/);
        await expect(myPage.myButton).toBeVisible();
    });

    test('should handle user action successfully', async ({ page }) => {
        await myPage.fillForm({ value: 'test' });
        await expect(page.getByText('Success')).toBeVisible();
    });
});
```

## Scope and referrals

This skill covers only **E2E tests** (complete user flows, via the browser).

- For unit tests (a single isolated function) → use the skill `gen-test`
- For integration tests, debugging, or error analysis → use the skill `test-debug`
- For code quality review of generated tests → use the agent skill `code-reviewer`

## Validation

After generation:

1. Verify that the file is in the runner's folder with the project's naming
2. Run the new spec, then the whole suite with `pnpm run test:e2e` (the dev server must be running when
   the config does not start it):
    - Cypress: `pnpm exec cypress run --spec cypress/e2e/<name>.cy.js`;
      interactive debug: `pnpm exec cypress open`
    - Playwright: `pnpm exec playwright test playwright/e2e/<name>.spec.ts`; report: `pnpm exec playwright show-report`;
      debug: `pnpm exec playwright test --ui`; one project: `--project=<name>` (a name from the config)
3. Verify that all selectors are stable (no dynamic CSS classes)
