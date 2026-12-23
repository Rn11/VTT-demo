import sharp from 'sharp';
import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Fackeln aus dem Baukasten leuchten,
 * die SL setzt, verschiebt und löscht feste Lichter; Spieler sehen in tiefer Dunkelheit ihren Schein.
 */

type Light = { id: string; x: number; y: number; on: boolean; kind: string; radius: number };
type State = { scenes: Record<string, { lights: Light[] }>; lightId: string | null };
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };

const CELL = 70;
const TOOL = 'Lichter';

const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<State>;

/** Helligkeit (0–255) eines kleinen Kartenausschnitts. */
async function brightness(page: Page, x: number, y: number): Promise<number> {
  const p = await toPage(page, x, y);
  const png = await page.screenshot({ clip: { x: p.x - 4, y: p.y - 4, width: 8, height: 8 } });
  const { channels } = await sharp(png).stats();
  return (channels[0]!.mean + channels[1]!.mean + channels[2]!.mean) / 3;
}

test('Feste Lichter: Baukasten-Fackel, setzen, ziehen, ausschalten, Handy', async ({
  browser,
  baseURL,
}) => {
  // Ohne Flackern: Sonst zeichnen beide Karten dauernd neu, und jede Mausbewegung wartet am
  // CI-Rechner (Software-WebGL) rund eine Sekunde darauf.
  const calm = { reducedMotion: 'reduce' } as const;
  const ctx = await browser.newContext(calm);
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Lichter', samples: false } })
  ).json()) as { adventure: { id: string; inviteToken: string } };
  const built = await ctx.request.post(`/api/adventures/${adv.id}/maps`, {
    data: {
      name: 'Halle',
      layout: {
        v: 1,
        w: 24,
        h: 14,
        tiles: 'f'.repeat(24 * 14),
        doors: [],
        props: [{ k: 'torch', x: 3.5, y: 3.5 }],
        seed: 1,
      },
    },
  });
  const { sceneId } = (await built.json()) as { sceneId: string };
  const miaCtx = await browser.newContext(calm);
  await miaCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Mia' } });
  await miaCtx.close();
  const { ws, act, snapshot } = await gmSocket(ctx, baseURL!, adv.id);
  const upsert = (m: { type: string }) => m.type === 'upsert';
  await act({ type: 'scene.activate', id: sceneId }, upsert);
  await act({ type: 'scene.update', id: sceneId, darkness: 1 }, upsert);
  const playerCtx = await browser.newContext(calm);
  await playerCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const gm = await ctx.newPage();
  const player = await playerCtx.newPage();
  for (const page of [gm, player]) {
    await page.goto(`/a/${adv.id}`);
    await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
    await expect(page.locator('.scene-curtain')).toHaveCount(0);
  }
  const lights = async () => (await state(gm)).scenes[sceneId]!.lights;

  // Fackel aus dem Baukasten leuchtet, der Rest der Halle ist schwarz.
  const torch = { x: 3.5 * CELL, y: 3.5 * CELL };
  const spot = { x: 14.5 * CELL, y: 7.5 * CELL };
  // Ohne Figur der Gruppe sieht niemand etwas.
  await expect.poll(() => brightness(player, torch.x + CELL, torch.y + CELL)).toBeLessThan(25);
  // Mit einer Figur der Gruppe (Mia) sieht auch Alex ohne eigene Figur ihren Teil.
  const mia = snapshot.players.find((p) => p.name === 'Mia')!.id;
  await act(
    {
      type: 'token.create',
      sceneId,
      name: 'Bo',
      assetId: null,
      color: '#aa3333',
      x: 1.5 * CELL,
      y: 12.5 * CELL,
      size: 1,
      hidden: false,
      ownerPlayerId: mia,
    },
    upsert,
  );
  await expect.poll(() => brightness(player, torch.x + CELL, torch.y + CELL)).toBeGreaterThan(40);
  expect(await brightness(player, spot.x + CELL, spot.y + CELL)).toBeLessThan(25);

  // Klick setzt ein Licht mit den gewählten Einstellungen.
  await gm.getByRole('button', { name: TOOL, exact: true }).click();
  const tools = gm.getByTestId('light-tools');
  await tools.getByLabel('Art').selectOption({ label: 'Laterne' });
  const at = await toPage(gm, spot.x, spot.y);
  await gm.mouse.click(at.x, at.y);
  await expect.poll(async () => (await lights()).length).toBe(2);
  expect((await lights())[1]).toMatchObject({ kind: 'lantern', radius: 6, on: true });
  await expect.poll(() => brightness(player, spot.x + CELL, spot.y + CELL)).toBeGreaterThan(40);

  // Langsames Verschieben der Karte auf leerer Stelle setzt nichts. Wenige Schritte zu je 2 px:
  // Am CI-Rechner kostet jeder rund eine Sekunde.
  const free = await toPage(gm, 20 * CELL, 2 * CELL);
  await gm.mouse.move(free.x, free.y);
  await gm.mouse.down();
  await gm.mouse.move(free.x + 10, free.y, { steps: 5 });
  await gm.mouse.move(free.x, free.y, { steps: 5 });
  await gm.mouse.up();
  await gm.waitForTimeout(300);
  expect(await lights()).toHaveLength(2);

  // Ziehen wählt und verschiebt.
  const to = await toPage(gm, spot.x + 3 * CELL, spot.y);
  await gm.mouse.move(at.x, at.y);
  await gm.mouse.down();
  await gm.mouse.move(to.x, to.y, { steps: 6 });
  await gm.mouse.up();
  await expect.poll(async () => (await lights())[1]!.x).toBeGreaterThan(spot.x + 2 * CELL);
  await expect(tools.getByLabel('Brennt')).toBeChecked();
  await gm.screenshot({ path: 'test-results/lichter-sl.png' });
  await player.screenshot({ path: 'test-results/lichter-spieler.png' });

  // Ausschalten: beim Spieler dunkel und aus den Daten verschwunden.
  await tools.getByLabel('Brennt').click();
  await expect.poll(async () => (await state(player)).scenes[sceneId]!.lights.length).toBe(1);
  // Erkundetes bliebe gedimmt sichtbar.
  ws.send(JSON.stringify({ type: 'explored.reset', sceneId }));
  await expect.poll(() => brightness(player, spot.x + 3 * CELL, spot.y + CELL)).toBeLessThan(25);

  // Handy: Feld passt in die Breite, lässt die obere Kartenhälfte frei, alles ist erreichbar.
  await gm.setViewportSize({ width: 390, height: 844 });
  const flyout = gm.locator('.map-flyout');
  await expect(flyout).toBeInViewport({ ratio: 1 });
  const map = (await gm.getByTestId('map').boundingBox())!;
  expect((await flyout.boundingBox())!.y).toBeGreaterThan(map.y + map.height * 0.4);
  expect(await flyout.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await gm.screenshot({ path: 'test-results/lichter-handy.png' });
  await tools.getByRole('button', { name: 'Löschen' }).click();
  await expect.poll(async () => (await lights()).length).toBe(1);
  await expect(tools.getByRole('button', { name: 'Löschen' })).toHaveCount(0);

  ws.close();
  await playerCtx.close();
  await ctx.close();
});

test('Wechsel zwischen dunklen Szenen verschiedener Größe zeigt die Karte', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Dunkel', samples: false } })
  ).json()) as { adventure: { id: string } };
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const build = async (name: string, w: number, h: number) => {
    const res = await ctx.request.post(`/api/adventures/${adv.id}/maps`, {
      data: {
        name,
        layout: { v: 1, w, h, tiles: 'f'.repeat(w * h), doors: [], props: [], seed: 1 },
      },
    });
    const { sceneId } = (await res.json()) as { sceneId: string };
    await act(
      { type: 'scene.update', id: sceneId, darkness: 1 },
      (m: { type: string }) => m.type === 'upsert',
    );
  };
  await build('Halle', 24, 14);
  await build('Keller', 12, 10);

  const gm = await ctx.newPage();
  const errors: string[] = [];
  gm.on('pageerror', (e) => errors.push(e.message));
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Szene' }).click();
  const sizes = { Halle: [24, 14], Keller: [12, 10] } as const;
  for (const name of ['Halle', 'Keller', 'Halle'] as const) {
    await gm.locator('.scene-list').getByText(name).click();
    await expect(gm.locator('.scene-curtain')).toHaveCount(0);
    // Die SL sieht durch die Dunkelheit: Der Boden ist zu erkennen, nicht nur der Hintergrund.
    await expect
      .poll(() => brightness(gm, 4.5 * CELL, 4.5 * CELL), { message: name })
      .toBeGreaterThan(40);
    // Die Dunkelheit deckt die ganze Karte: Ecke unten rechts so dunkel wie weiter oben.
    const [w, h] = sizes[name];
    const corner = () => brightness(gm, (w - 0.5) * CELL, (h - 0.5) * CELL);
    const inside = () => brightness(gm, 4.5 * CELL, 4.5 * CELL);
    await expect
      .poll(async () => (await corner()) / (await inside()), { message: `${name}: Ecke` })
      .toBeLessThan(1.4);
  }
  expect(errors).toEqual([]);
  ws.close();
  await ctx.close();
});
