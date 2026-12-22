import { expect, test, type Page } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (richtet das Konto ein). Kompendium-Liste: lange Untertitel (z. B. Delta Green mit SAN-Verlust) brechen um,
 * die Seitenleiste scrollt nie quer, der Ziehgriff überlappt keinen Text. Breit und Handy.
 */

/** Größter Überstand eines Vorfahren der Liste (0 = nirgends Querscrollen). */
const overflowX = (page: Page) =>
  page.evaluate(() => {
    let max = 0;
    for (let el = document.querySelector('.comp-list'); el; el = el.parentElement) {
      max = Math.max(max, el.scrollWidth - el.clientWidth);
    }
    return max;
  });

/** Überlappt der Ziehgriff den Text eines Eintrags? */
const gripOverlaps = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="comp-entry"]')].some((li) => {
      const grip = li.querySelector('.comp-grip')?.getBoundingClientRect();
      const text = li.querySelector('.comp-head .grow')?.getBoundingClientRect();
      return !!grip && !!text && text.right > grip.left + 1 && text.bottom > grip.top;
    }),
  );

test('Kompendium: Untertitel umbrechen, kein Querscrollen (breit und Handy)', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const gm = await ctx.newPage();
  const api = ctx.request;
  expect(await loginGm(ctx)).toBe(true);
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Kompendium', samples: true } })
    ).json()
  ).adventure as { id: string };

  await gm.goto(`/a/${adv.id}`);
  await expect(gm.getByTestId('map').locator('canvas')).toBeVisible();
  await gm.getByRole('tab', { name: 'Kompendium' }).click();
  // Filter nach Art und HG: Drachen ab HG 17; eine kleinere Obergrenze zieht die Untergrenze mit.
  await gm.getByLabel('Art der Kreatur').selectOption('dragon');
  await gm.getByLabel('HG mindestens').selectOption('17');
  await expect(gm.getByTestId('comp-entry').first()).toContainText('Ausgewachsener');
  await gm.getByLabel('HG höchstens').selectOption('1');
  await expect(gm.getByLabel('HG mindestens')).toHaveValue('1');
  await expect(gm.getByTestId('comp-entry').first()).toContainText('HG 1');
  await gm.getByLabel('Art der Kreatur').selectOption('');
  await gm.getByLabel('HG mindestens').selectOption('');
  await gm.getByLabel('HG höchstens').selectOption('');

  await gm.getByLabel(/^Suchen/).fill('Besucher');
  const entry = gm.getByTestId('comp-entry').filter({ hasText: 'SAN-Verlust' }).first();
  await expect(entry).toBeVisible();

  for (const width of [1400, 360]) {
    await gm.setViewportSize({ width, height: 900 });
    await entry.scrollIntoViewIfNeeded();
    expect(await overflowX(gm), `Querscrollen bei ${width}px`).toBeLessThanOrEqual(0);
    expect(await gripOverlaps(gm), `Griff überlappt bei ${width}px`).toBe(false);
    // Untertitel vollständig sichtbar (umbrochen statt abgeschnitten).
    const meta = entry.locator('.comp-meta');
    const clipped = await meta.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(clipped, `Untertitel abgeschnitten bei ${width}px`).toBe(false);
    await entry.screenshot({ path: test.info().outputPath(`kompendium-${width}.png`) });
  }
  await ctx.close();
});
