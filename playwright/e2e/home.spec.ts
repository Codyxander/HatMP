import { expect, test } from '@playwright/test';

test.describe('HatMP smoke test', () => {
  test('reveals the home page after age confirmation', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('#age-gate')).toBeVisible();
    await page.getByRole('button', { name: 'I am 18 or older' }).click();

    await expect(page.locator('#age-gate')).toBeHidden();
    await expect(page.locator('#home-view')).toBeVisible();
  });
});
