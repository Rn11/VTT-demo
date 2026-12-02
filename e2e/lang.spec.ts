import { expect, test } from '@playwright/test';

test('Sprache umschalten: Englisch und zurück, Wahl bleibt nach Neuladen', async ({ page }) => {
  await page.goto('/');
  const toggle = page.getByTestId('lang-toggle');
  await expect(toggle).toHaveText('Language: English');
  await toggle.click();
  await expect(page.getByText(/game master/i).first()).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.reload();
  await expect(page.getByTestId('lang-toggle')).toHaveText('Sprache: Deutsch');
  await page.getByTestId('lang-toggle').click();
  await expect(page.getByText(/Spielleitung/).first()).toBeVisible();
});
