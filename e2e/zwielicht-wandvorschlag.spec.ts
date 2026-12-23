import sharp from 'sharp';
import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL lässt Raster und Wände aus dem
 * Kartenbild vorschlagen, löscht einen Tisch und übernimmt; Rückgängig nimmt alles zurück.
 */

type Scene = {
  id: string;
  gridSize: number;
  gridOffsetX: number;
  gridOffsetY: number;
  walls: number[][];
};
type Store = { getState(): { scenes: Record<string, Scene>; mapTool: string } };
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };

const CELL = 80;
const W = 14 * CELL;
const H = 10 * CELL;

/** Raum im Fels, 10 × 6 Felder, mit Rasterlinien und einem großen Tisch. */
function mapPng(): Promise<Buffer> {
  const lines = [
    ...Array.from({ length: 14 }, (_, i) => `M${i * CELL} 0V${H}`),
    ...Array.from({ length: 10 }, (_, i) => `M0 ${i * CELL}H${W}`),
  ].join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" fill="#1c1a18"/>
    <rect x="160" y="160" width="800" height="480" fill="#c8bda6"/>
    <rect x="480" y="320" width="200" height="120" fill="#2a2018"/>
    <path d="${lines}" stroke="#8a8272" stroke-width="2"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

const click = async (page: Page, x: number, y: number) => {
  const p = await page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
  await page.mouse.click(p.x, p.y);
};

test('Wände und Raster aus dem Kartenbild vorschlagen, prüfen und übernehmen', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Vorschlag', samples: false } })
    ).json()
  ).adventure as { id: string };
  const up = await gmCtx.request.post(`/api/adventures/${adv.id}/assets`, {
    multipart: { file: { name: 'gruft.png', mimeType: 'image/png', buffer: await mapPng() } },
  });
  expect(up.ok()).toBe(true);
  const { asset } = (await up.json()) as { asset: { id: string } };
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const made = await act({ type: 'scene.create', name: 'Gruft' }, (m) => m.type === 'upsert');
  const { id } = made.item as Scene;
  await act(
    { type: 'scene.update', id, mapAssetId: asset.id },
    (m) => m.type === 'upsert' && m.kind === 'scene',
  );

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const scene = () =>
    gm.evaluate((key) => (window as unknown as { __vtt: Store }).__vtt.getState().scenes[key]!, id);

  await gm.getByRole('button', { name: 'Wand zeichnen' }).click();
  await gm.getByRole('button', { name: 'Aus dem Bild vorschlagen' }).click();
  const box = gm.getByRole('group', { name: 'Aus dem Bild vorschlagen' });
  const status = box.getByRole('status');
  await expect(status).toHaveText('Vorgeschlagene Wandstücke: 8');

  // Raster: 80 Pixel, beginnt am Kartenrand.
  await expect(box.getByLabel('Feldgröße im Bild')).toHaveValue(String(CELL));
  await box.getByRole('button', { name: 'Raster übernehmen' }).click();
  await expect.poll(async () => (await scene()).gridSize).toBe(CELL);
  expect(await scene()).toMatchObject({ gridOffsetX: 0, gridOffsetY: 0 });
  await expect(box.getByRole('button', { name: 'Raster passt schon' })).toBeDisabled();
  if (process.env.SHOT) await gm.screenshot({ path: process.env.SHOT });

  // Der Tisch ist keine Wand: ein Klick auf seinen Rand löscht den ganzen Umriss.
  await click(gm, 580, 334);
  await expect(status).toHaveText('Vorgeschlagene Wandstücke: 4');
  await box.getByRole('button', { name: 'Gelöschtes zurückholen' }).click();
  await expect(status).toHaveText('Vorgeschlagene Wandstücke: 8');
  await click(gm, 580, 334);
  await expect(status).toHaveText('Vorgeschlagene Wandstücke: 4');
  expect((await scene()).walls).toEqual([]);

  await box.getByRole('button', { name: 'Wände übernehmen' }).click();
  await expect.poll(async () => (await scene()).walls.length).toBe(4);
  for (const w of (await scene()).walls) expect(w[0] === w[2] || w[1] === w[3]).toBe(true);

  // Noch einmal: Was schon Wand ist, wird nicht wieder vorgeschlagen (nur der Tisch).
  await gm.getByRole('button', { name: 'Aus dem Bild vorschlagen' }).click();
  await expect(status).toHaveText('Vorgeschlagene Wandstücke: 0');
  await box.getByRole('button', { name: 'Gelöschtes zurückholen' }).click();
  await expect(status).toHaveText('Vorgeschlagene Wandstücke: 4');

  await gm.getByRole('button', { name: 'Rückgängig (Strg+Z)' }).click();
  await expect.poll(async () => (await scene()).walls.length).toBe(0);

  ws.close();
  await gmCtx.close();
});
