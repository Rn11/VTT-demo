import sharp from 'sharp';
import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Niedrige Wände und Blick hinab
 * (#127): Die SL zieht eine 3 m hohe Mauer, der Spieler kommt nur fliegend hinüber. Durch eine
 * Öffnung im Boden sieht er Karte und Ork des Stockwerks darunter, durch eine verborgene nichts.
 */

type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
type View = {
  below: { map: object | null; tokens: { name: string }[] } | null;
  tokens: Record<string, { name: string; x: number; elevation?: number }>;
  scenes: Record<string, { walls: number[][]; regions: { effect: string; fall?: number }[] }>;
};
const view = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<View>;

/** Karte in einer Farbe mit hellen Feldlinien, damit man Oben und Unten unterscheidet. */
async function floorImage(color: string): Promise<Buffer> {
  const lines = Array.from({ length: 20 }, (_, i) => i * 70)
    .map((v) => `<path d="M${v} 0V980M0 ${v}H1400" stroke="#fff" stroke-opacity=".12"/>`)
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="980"><rect width="1400" height="980" fill="${color}"/>${lines}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** Farbe der Karte an einer Stelle (kleiner Ausschnitt eines Bildschirmfotos). */
async function colorAt(page: Page, x: number, y: number): Promise<{ r: number; b: number }> {
  const p = await toPage(page, x, y);
  const png = await page.screenshot({ clip: { x: p.x - 3, y: p.y - 3, width: 6, height: 6 } });
  const { channels } = await sharp(png).stats();
  return { r: channels[0]!.mean, b: channels[2]!.mean };
}

test('niedrige Wand überfliegen und durch eine Öffnung hinabsehen', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Galerie', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);
  const upload = async (name: string, color: string) => {
    const buffer = await floorImage(color);
    const res = await api.post(`/api/adventures/${adv.id}/assets`, {
      multipart: { file: { name, mimeType: 'image/png', buffer } },
    });
    return ((await res.json()) as { asset: { id: string } }).asset.id;
  };
  const [upMap, downMap] = [
    await upload('oben.png', '#6b4a2e'),
    await upload('unten.png', '#24508a'),
  ];

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const isScene = (m: Msg) => m.type === 'upsert' && m.kind === 'scene';
  const made = async (msg: Msg, name: string) =>
    (
      (await act(msg, (m) => isScene(m) && (m.item as { name: string }).name === name)).item as {
        id: string;
      }
    ).id;
  const up = await made({ type: 'scene.create', name: 'Galerie' }, 'Galerie');
  const down = await made(
    { type: 'floor.add', sceneId: up, where: 'below', name: 'Halle' },
    'Halle',
  );
  await act({ type: 'scene.update', id: up, mapAssetId: upMap }, isScene);
  await act({ type: 'scene.update', id: down, mapAssetId: downMap }, isScene);
  const token = async (over: object) =>
    (
      await act(
        {
          type: 'token.create',
          sceneId: up,
          assetId: null,
          color: '#aa3333',
          size: 1,
          hidden: false,
          ownerPlayerId: null,
          ...over,
        } as Msg,
        (m) => m.type === 'upsert' && m.kind === 'token',
      )
    ).item as { id: string };
  const ada = await token({ name: 'Ada', x: 245, y: 455, ownerPlayerId: playerId });
  await token({ name: 'Ork', sceneId: down, x: 945, y: 455 });

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect.poll(async () => Object.keys((await view(player)).tokens)).toEqual([ada.id]);

  // 3 m hohe Mauer (zwei Felder) quer über die Karte.
  await gm.getByRole('button', { name: 'Wand zeichnen' }).click();
  await gm.getByTestId('wall-top').fill('3');
  await gm.getByTestId('wall-top').press('Enter');
  const w0 = await toPage(gm, 420, 150);
  // Nicht tiefer: Dort liegt das Werkzeugfeld über der Karte.
  const w1 = await toPage(gm, 420, 700);
  await gm.mouse.click(w0.x, w0.y);
  await gm.mouse.click(w1.x, w1.y);
  await gm.keyboard.press('Enter');
  if (process.env.SHOT_DIR) await gm.screenshot({ path: `${process.env.SHOT_DIR}/wand.png` });
  const tops = async () => (await view(player)).scenes[up]?.walls.map((w) => w[4]);
  await expect.poll(tops).toEqual([2]);

  // Am Boden bleibt Ada davor stehen, in 3 m Höhe zieht sie darüber.
  const drag = async (toX: number) => {
    const from = (await view(player)).tokens[ada.id]!;
    const a = await toPage(player, from.x, 455);
    const b = await toPage(player, toX, 455);
    await player.mouse.move(a.x, a.y);
    await player.mouse.down();
    await player.mouse.move(b.x, b.y, { steps: 12 });
    await player.mouse.up();
  };
  const adaX = async () => (await view(gm)).tokens[ada.id]!.x;
  await drag(595);
  await expect.poll(adaX).toBeGreaterThan(245);
  expect(await adaX()).toBeLessThan(420);
  await act({ type: 'token.elevate', id: ada.id, elevation: 2 }, (m) => m.type === 'upsert');
  await expect.poll(async () => (await view(player)).tokens[ada.id]?.elevation).toBe(2);
  // Kurze Sperre nach dem Loslassen abwarten (DROP_SETTLE_MS).
  await player.waitForTimeout(500);
  await drag(595);
  await expect.poll(adaX).toBe(595);

  // Vorhandene Wand per Klick wieder bis zur Decke.
  await gm.getByTestId('wall-top').fill('');
  await gm.getByTestId('wall-top').press('Enter');
  await gm.getByLabel('Vorhandene Wände ändern').check();
  const mid = await toPage(gm, 420, 300);
  await gm.mouse.click(mid.x, mid.y);
  await expect.poll(tops).toEqual([undefined]);

  // Öffnung im Boden: erst sichtbar, dann verborgen.
  await gm.getByRole('button', { name: 'Regionen' }).click();
  await gm.getByRole('button', { name: 'Rechteck' }).click();
  const c0 = await toPage(gm, 770, 280);
  const c1 = await toPage(gm, 1120, 630);
  await gm.mouse.move(c0.x, c0.y);
  await gm.mouse.down();
  await gm.mouse.move(c1.x, c1.y, { steps: 5 });
  await gm.mouse.up();
  expect((await view(player)).below).toBeNull();
  await gm.getByTestId('region-effect').selectOption('opening');
  await expect(gm.getByTestId('region-opening-note')).toContainText('Halle');
  await expect
    .poll(async () => (await view(player)).below?.tokens.map((t) => t.name))
    .toEqual(['Ork']);
  // In der Öffnung blau (unten), daneben braun (oben) – beim Spieler wie bei der SL.
  for (const page of [player, gm]) {
    await expect
      .poll(async () => {
        const c = await colorAt(page, 1050, 330);
        return c.b > c.r;
      })
      .toBe(true);
    const beside = await colorAt(page, 1225, 330);
    expect(beside.r).toBeGreaterThan(beside.b);
  }
  if (process.env.SHOT_DIR) {
    await player.screenshot({ path: `${process.env.SHOT_DIR}/spieler.png` });
    await gm.screenshot({ path: `${process.env.SHOT_DIR}/sl-oeffnung.png` });
  }

  // Neue Öffnungen lassen Figuren stürzen; Höhe in Metern einstellbar.
  await expect(gm.getByTestId('region-fall')).toBeChecked();
  await expect(gm.getByTestId('region-fall-height')).toHaveValue('3');
  await gm.getByTestId('region-fall-height').fill('6');
  await gm.getByTestId('region-fall-height').press('Tab');
  const region = async () => (await view(gm)).scenes[up]?.regions.at(-1);
  await expect.poll(region).toMatchObject({ fall: 4 });
  if (process.env.SHOT_DIR) await gm.screenshot({ path: `${process.env.SHOT_DIR}/sturz-sl.png` });
  // Bob fällt hinein: Protokoll beim Spieler oben, Figur ist weg.
  const bob = await token({ name: 'Bob', x: 595, y: 595 });
  await expect.poll(async () => bob.id in (await view(player)).tokens).toBe(true);
  await act({ type: 'token.move', id: bob.id, x: 805, y: 315 }, (m) => m.type === 'message');
  await expect(player.getByText('Bob stürzt in die Tiefe (6 m)').first()).toBeVisible();
  await expect.poll(async () => bob.id in (await view(player)).tokens).toBe(false);
  if (process.env.SHOT_DIR) await player.screenshot({ path: `${process.env.SHOT_DIR}/sturz.png` });

  await gm.getByLabel('Für Spieler sichtbar').click();
  await expect.poll(async () => (await view(player)).below).toBeNull();
  await expect
    .poll(async () => {
      const c = await colorAt(player, 1050, 330);
      return c.r > c.b;
    })
    .toBe(true);

  // Handy: Höhenfeld und Hinweise bleiben im Bild.
  await gm.setViewportSize({ width: 390, height: 844 });
  for (const tool of ['Wand zeichnen', 'Tür setzen']) {
    await gm.getByRole('button', { name: tool }).click();
    const box = (await gm.getByTestId('wall-top').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    // Lange Knopftexte brechen um, statt aus dem Feld zu ragen.
    const spill = await gm
      .locator('.map-flyout button')
      .evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth + 1).length);
    expect(spill).toBe(0);
    if (process.env.SHOT_DIR)
      await gm.screenshot({ path: `${process.env.SHOT_DIR}/handy-${tool.slice(0, 3)}.png` });
  }

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
