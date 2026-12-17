import { expect, test } from '@playwright/test';

test.describe('HatMP smoke test', () => {
  test('reveals the home page after age confirmation', async ({ page }) => {
    await page.goto('/');

    // The dialog is visible from the first paint (`open` in index.html); `:modal` only matches once
    // main.ts has run initAgeGate(), so the click below cannot land on an unwired button.
    await expect(page.locator('#age-gate:modal')).toBeVisible();
    await page.getByRole('button', { name: 'I am 18 or older' }).click();

    await expect(page.locator('#age-gate')).toBeHidden();
    await expect(page.locator('#home-view')).toBeVisible();
  });
});
