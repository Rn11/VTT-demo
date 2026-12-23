import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Figur am Handy antippen: Ihr Feld
 * geht unter dem Finger auf, das Antippen darf dort keinen Knopf auslösen.
 */

const CELL = 70;
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };

test('Figur antippen löst keinen Knopf im aufgehenden Feld aus', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Antippen', samples: false } })
  ).json()) as { adventure: { id: string } };
  const built = await ctx.request.post(`/api/adventures/${adv.id}/maps`, {
    data: {
      name: 'Halle',
      layout: { v: 1, w: 16, h: 16, tiles: 'f'.repeat(16 * 16), doors: [], props: [], seed: 1 },
    },
  });
  const { sceneId } = (await built.json()) as { sceneId: string };
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const upsert = (m: { type: string }) => m.type === 'upsert';
  await act({ type: 'scene.activate', id: sceneId }, upsert);
  const spot = { x: 11.5 * CELL, y: 11.5 * CELL };
  const created = await act(
    {
      type: 'token.create',
      sceneId,
      name: 'Skelett',
      assetId: null,
      color: '#3366aa',
      ...spot,
      size: 1,
      hidden: false,
      ownerPlayerId: null,
    },
    upsert,
  );
  const token = created.item as { id: string };

  const gm = await ctx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect(gm.locator('.scene-curtain')).toHaveCount(0);
  await gm.evaluate(() => {
    const hits: string[] = [];
    (window as unknown as { hits: string[] }).hits = hits;
    addEventListener('click', (e) => hits.push((e.target as Element).tagName), true);
  });
  const at = await gm.evaluate(
    ({ x, y }) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(x, y),
    spot,
  );
  // Feld aufklappen und Figur abwählen: Beim nächsten Antippen geht es gleich groß auf.
  const select = (ids: string[]) =>
    gm.evaluate(
      (x) =>
        (
          window as unknown as {
            __vtt: { getState(): { selectTokens(ids: string[]): void } };
          }
        ).__vtt
          .getState()
          .selectTokens(x),
      ids,
    );
  await select([token.id]);
  await gm.getByTestId('token-tools-toggle').tap();
  await select([]);
  await expect(gm.getByTestId('selected-token-chip')).toHaveCount(0);
  await gm.evaluate(() => (window as unknown as { hits: string[] }).hits.splice(0));

  // Wie ein echter Finger: Zwischen Aufsetzen und Loslassen ist das Feld schon da.
  const cdp = await ctx.newCDPSession(gm);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  const chip = gm.getByTestId('selected-token-chip');
  await expect(chip).toContainText('Skelett');
  const box = (await chip.boundingBox())!;
  expect(at.y).toBeGreaterThan(box.y);
  expect(at.y).toBeLessThan(box.y + box.height);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await gm.waitForTimeout(500);
  expect(await gm.evaluate(() => (window as unknown as { hits: string[] }).hits)).toEqual([]);
  await expect(chip).toContainText('Skelett');

  // Auf langsamen Rechnern zählt das Halten schon als langes Drücken, dann liegt das Kartenmenü davor.
  const menu = gm.locator('.map-menu');
  if (await menu.isVisible()) await gm.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  // Danach gehen die Knöpfe normal, und keiner ragt aus dem Feld.
  await chip.getByTestId('torch').getByRole('button', { name: 'Fackel' }).tap();
  await expect(chip.getByTestId('torch')).toContainText('Fackel');
  expect(await chip.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  ws.close();
  await ctx.close();
});
