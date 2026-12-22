import sharp from 'sharp';
import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL legt ein Bild als Objekt ab,
 * zieht, dreht und skaliert es, wechselt per Klick das Bild; Spieler sehen nur Sichtbares.
 */

type Prop = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  assetId: string;
  altId: string | null;
  swapped: boolean;
};
type State = { scenes: Record<string, { props: Prop[] }>; mapTool: string; propId: string | null };
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };

const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<State>;
const picture = (color: string) =>
  sharp({ create: { width: 200, height: 100, channels: 3, background: color } })
    .png()
    .toBuffer();

/** Mittlere Farbe eines kleinen Kartenausschnitts. */
async function colorAt(page: Page, x: number, y: number): Promise<number[]> {
  const p = await toPage(page, x, y);
  const png = await page.screenshot({ clip: { x: p.x - 3, y: p.y - 3, width: 6, height: 6 } });
  return (await sharp(png).stats()).channels.slice(0, 3).map((c) => c.mean);
}
const isRed = ([r, g]: number[]) => r! > 120 && g! < 90;
const isGreen = ([r, g]: number[]) => g! > 100 && r! < 90;

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

test('Objekte: ablegen, ziehen, drehen, skalieren, Bild wechseln, verbergen', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext();
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Möbel', samples: false } })
  ).json()) as { adventure: { id: string; inviteToken: string } };
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const scene = (
    await act(
      { type: 'scene.create', name: 'Halle' },
      (m) => m.type === 'upsert' && (m.item as { name?: string }).name === 'Halle',
    )
  ).item as { id: string; gridSize: number };
  await act({ type: 'scene.activate', id: scene.id }, (m) => m.type === 'upsert');
  const g = scene.gridSize;
  for (const [name, color] of [
    ['Truhe offen', '#1fae3c'],
    ['Truhe zu', '#c81e1e'],
  ] as const) {
    const res = await ctx.request.post(`/api/adventures/${adv.id}/assets`, {
      multipart: {
        file: { name: `${name}.png`, mimeType: 'image/png', buffer: await picture(color) },
      },
    });
    expect(res.ok()).toBe(true);
  }
  const playerCtx = await browser.newContext();
  await playerCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const gm = await ctx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect(gm.locator('.scene-curtain')).toHaveCount(0);
  const prop = async () => (await state(gm)).scenes[scene.id]!.props[0]!;

  // Ablegen: neues Objekt liegt in der Kartenmitte und ist gewählt.
  await gm.getByRole('button', { name: 'Objekte', exact: true }).click();
  const tools = gm.getByTestId('prop-tools');
  await tools.getByLabel('Bild als Objekt ablegen').selectOption({ label: 'Truhe zu' });
  await expect(tools.getByLabel('Name (nur für dich)')).toBeVisible();
  const placed = await prop();
  expect([placed.w, placed.h]).toEqual([2 * g, g]);
  await expect.poll(async () => isRed(await colorAt(gm, placed.x + g / 4, placed.y))).toBe(true);

  // Ziehen: rastet mit der Ecke auf halbe Felder ein.
  const to = { x: placed.x - 3 * g - 5, y: placed.y - g + 6 };
  await drag(gm, await toPage(gm, placed.x, placed.y), await toPage(gm, to.x, to.y));
  await expect.poll(async () => (await prop()).x).toBeLessThan(placed.x - 2 * g);
  const moved = await prop();
  expect((moved.x - moved.w / 2) % (g / 2)).toBe(0);

  // Ecke: doppelte Größe. Griff oben: Vierteldrehung.
  const corner = { x: moved.x + g, y: moved.y + g / 2 };
  await drag(
    gm,
    await toPage(gm, corner.x, corner.y),
    await toPage(gm, corner.x + 2 * g, corner.y + g),
  );
  await expect.poll(async () => (await prop()).w).toBe(4 * g);
  const big = await prop();
  expect(big.h).toBe(2 * g);
  const top = await toPage(gm, big.x, big.y - big.h / 2);
  const right = await toPage(gm, big.x + 3 * g, big.y);
  await drag(gm, { x: top.x, y: top.y - 30 }, right);
  await expect.poll(async () => (await prop()).angle).toBe(90);
  await gm.screenshot({ path: 'test-results/objekte-sl.png' });

  // Zweites Bild, dann mit der freien Hand anklicken.
  await tools.getByLabel('Zweites Bild').selectOption({ label: 'Truhe offen' });
  await expect.poll(async () => (await prop()).altId).not.toBeNull();
  await gm.getByRole('button', { name: 'Objekte', exact: true }).click();
  await expect.poll(async () => (await state(gm)).mapTool).toBe('pan');
  const player = await playerCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect(player.locator('.scene-curtain')).toHaveCount(0);
  await expect.poll(async () => isRed(await colorAt(player, big.x + g / 4, big.y))).toBe(true);
  const spot = await toPage(gm, big.x + g / 4, big.y);
  await gm.mouse.click(spot.x, spot.y);
  await expect.poll(async () => (await prop()).swapped).toBe(true);
  await expect.poll(async () => isGreen(await colorAt(gm, big.x + g / 4, big.y))).toBe(true);
  await expect.poll(async () => isGreen(await colorAt(player, big.x + g / 4, big.y))).toBe(true);
  // Doppelklick ist ein Signal und wechselt nichts.
  await gm.mouse.dblclick(spot.x, spot.y);
  await gm.waitForTimeout(600);
  expect((await prop()).swapped).toBe(true);
  // Ziehen auf dem Objekt verschiebt die Karte und wechselt nichts.
  await drag(gm, spot, { x: spot.x + 60, y: spot.y + 20 });
  expect((await prop()).swapped).toBe(true);

  // Handy: Feld passt in die Breite, alles darin ist erreichbar.
  await gm.setViewportSize({ width: 390, height: 844 });
  await gm.getByRole('button', { name: 'Objekte', exact: true }).click();
  await tools.getByLabel('Objekt wählen').selectOption({ index: 1 });
  // Das Feld lässt die obere Kartenhälfte frei: Objekt bleibt sichtbar und ziehbar.
  const flyout = gm.locator('.map-flyout');
  await expect(flyout).toBeInViewport({ ratio: 1 });
  await gm.screenshot({ path: 'test-results/objekte-handy.png' });
  const map = (await gm.getByTestId('map').boundingBox())!;
  expect((await flyout.boundingBox())!.y).toBeGreaterThan(map.y + map.height * 0.4);
  expect(await flyout.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await tools.getByRole('button', { name: 'Löschen' }).scrollIntoViewIfNeeded();
  await gm.screenshot({ path: 'test-results/objekte-handy-unten.png' });

  // Verbergen: weg beim Spieler, blass bei der SL.
  await tools.getByLabel('Für Spieler sichtbar').click();
  await expect.poll(async () => (await state(player)).scenes[scene.id]!.props).toHaveLength(0);
  await expect.poll(async () => isGreen(await colorAt(player, big.x + g / 4, big.y))).toBe(false);
  await tools.getByRole('button', { name: 'Löschen' }).click();
  await expect.poll(async () => (await state(gm)).scenes[scene.id]!.props).toHaveLength(0);

  ws.close();
  await playerCtx.close();
  await ctx.close();
});
