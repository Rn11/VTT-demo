import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Lesbarkeit im Menü „Mehr“:
 * Schriftgröße, Kontrast und Muster gelten sofort, bleiben nach dem Neuladen und passen aufs Handy.
 */

const fontSize = (page: Page) =>
  page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('Lesbarkeit: Schrift, Kontrast und Muster je Gerät', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  expect(await loginGm(ctx)).toBe(true);
  const res = await ctx.request.post('/api/adventures', {
    data: { name: 'Lesbarkeit', samples: true },
  });
  const adv = (await res.json()).adventure as { id: string };
  const { ws, snapshot, act } = await gmSocket(ctx, baseURL!, adv.id);
  const scene = snapshot.scenes[0]!;
  const figures = [
    ['Freundin', 'friend', 20],
    ['Händler', 'neutral', 9],
    ['Ork', 'foe', 4],
  ] as const;
  for (const [i, [name, stance, hp]] of figures.entries()) {
    const made = (await act(
      {
        type: 'token.create',
        sceneId: scene.id,
        name,
        assetId: null,
        color: '#888888',
        stance,
        size: 1,
        x: scene.gridSize * (4.5 + i * 2),
        y: scene.gridSize * 4.5,
        hidden: false,
        ownerPlayerId: null,
      },
      (m) => m.type === 'upsert' && m.kind === 'token',
    )) as unknown as { item: { id: string } };
    await act(
      { type: 'token.update', id: made.item.id, hp, hpMax: 20 },
      (m) => m.type === 'upsert' && m.kind === 'token',
    );
  }

  const page = await ctx.newPage();
  await page.goto(`/a/${adv.id}`);
  await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const normal = await fontSize(page);
  expect(normal).toBe(15);
  await page.screenshot({ path: 'test-results/lesbarkeit-vorher.png' });

  await page.locator('.topbar').getByRole('button', { name: 'Mehr' }).click();
  const menu = page.getByRole('group', { name: 'Lesbarkeit' });
  await menu.getByLabel('Schriftgröße').selectOption('huge');
  await menu.getByLabel('Hoher Kontrast').check();
  await menu.getByLabel('Muster statt nur Farben').check();
  expect(await fontSize(page)).toBeCloseTo(normal * 1.3);
  await page.screenshot({ path: 'test-results/lesbarkeit-menue.png' });

  await page.reload();
  await expect(page.locator('html')).toHaveClass(/high-contrast/);
  await expect(page.locator('html')).toHaveClass(/patterns/);
  expect(await fontSize(page)).toBeCloseTo(normal * 1.3);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await page.evaluate(() => {
    const map = (window as unknown as { __vttMap: { world: { scale: { set(n: number): void } } } })
      .__vttMap;
    map.world.scale.set(1.6);
  });
  await page.getByRole('tab', { name: 'Gruppe' }).click();
  await page.screenshot({ path: 'test-results/lesbarkeit-nachher.png' });

  // Handy: nichts ragt seitlich heraus, das Menü bleibt bedienbar.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.topbar').getByRole('button', { name: 'Mehr' }).click();
  await expect(page.locator('.more-panel')).toBeInViewport({ ratio: 1 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/lesbarkeit-handy.png' });
  // Das offene Menü liegt über den Leisten der Karte.
  await page.locator('.more-panel').getByRole('button', { name: 'Tastaturkürzel' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  ws.close();
  await ctx.close();
});
