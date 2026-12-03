import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/*
 * Barrierefreiheit (läuft zuletzt: die anderen Tests richten das Konto ein): automatische WCAG-2.1-A/AA-Prüfung (axe) für Start, Übersicht,
 * Spieltisch der Spielleitung und des Spielers. Die Karte selbst (Canvas) prüft axe nicht.
 */

async function audit(page: Page, name: string) {
  // Einblende-Animationen abwarten, sonst misst axe Zwischenfarben.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  const found = result.violations.map(
    (v) =>
      `${name}: ${v.id} (${v.impact}) ${v.help}\n` +
      v.nodes
        .slice(0, 5)
        .map((n) => `    ${n.target.join(' ')} – ${n.failureSummary?.split('\n')[1] ?? ''}`)
        .join('\n'),
  );
  return found;
}

test('Start, Übersicht und Spieltisch ohne WCAG-Verstöße', async ({ browser }) => {
  test.setTimeout(120_000);
  const gmCtx = await browser.newContext();
  const gm = await gmCtx.newPage();
  const found: string[] = [];

  await gm.goto('/');
  await expect(gm.getByTestId('lang-toggle')).toBeVisible();
  found.push(...(await audit(gm, 'Start')));

  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Zugang', samples: true } })).json()
  ).adventure as { id: string; inviteToken: string };
  await gm.goto('/');
  await expect(gm.getByText('Zugang').first()).toBeVisible();
  found.push(...(await audit(gm, 'Übersicht')));

  await gm.goto(`/a/${adv.id}`);
  await expect(gm.getByTestId('map').locator('canvas')).toBeVisible();
  await gm.waitForTimeout(800);
  found.push(...(await audit(gm, 'Spieltisch SL')));
  // Jeder Reiter der Seitenleiste
  const tabs = gm.getByRole('tab');
  const n = await tabs.count();
  for (let i = 0; i < n; i++) {
    const tab = tabs.nth(i);
    const label = (await tab.textContent())?.trim() ?? String(i);
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    found.push(...(await audit(gm, `SL-Reiter ${label}`)));
  }

  const pCtx = await browser.newContext();
  const player = await pCtx.newPage();
  await player.goto(`/join/${adv.inviteToken}`);
  await expect(player.getByLabel('Dein Name')).toBeVisible();
  found.push(...(await audit(player, 'Beitreten')));
  await player.getByLabel('Dein Name').fill('Alex');
  await player.getByRole('button', { name: 'Beitreten' }).click();
  await expect(player.getByTestId('map').locator('canvas')).toBeVisible();
  await player.waitForTimeout(800);
  found.push(...(await audit(player, 'Spieltisch Spieler')));

  expect(found, found.join('\n')).toEqual([]);
});
