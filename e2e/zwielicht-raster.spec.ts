import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL umrandet ein Feld auf der Karte,
 * Größe und Versatz passen danach; nachstellen, Figur rastet im verschobenen Raster ein.
 */

type Scene = { id: string; gridSize: number; gridOffsetX: number; gridOffsetY: number };
type State = {
  scenes: Record<string, Scene>;
  tokens: Record<string, { x: number; y: number }>;
  mapTool: string;
};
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

test('Raster am Kartenbild ausrichten, nachstellen und einrasten', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Raster', samples: false } })
    ).json()
  ).adventure as { id: string };
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const made = await act({ type: 'scene.create', name: 'Halle' }, (m) => m.type === 'upsert');
  const { id } = made.item as Scene;
  await act(
    {
      type: 'token.create',
      sceneId: id,
      name: 'Ork',
      assetId: null,
      color: '#aa3333',
      x: 1200,
      y: 900,
      size: 1,
      hidden: false,
      ownerPlayerId: null,
    },
    (m) => m.type === 'upsert' && m.kind === 'token',
  );

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect.poll(async () => Object.keys((await state(gm)).tokens).length).toBe(1);
  const drag = async (from: [number, number], to: [number, number]) => {
    const a = await toPage(gm, ...from);
    const b = await toPage(gm, ...to);
    await gm.mouse.move(a.x, a.y);
    await gm.mouse.down();
    await gm.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    await gm.mouse.move(b.x, b.y, { steps: 4 });
    await gm.mouse.up();
  };
  const scene = async () => (await state(gm)).scenes[id]!;

  // 5 × 5 Felder zu je 100 Pixeln ab (630, 440): Versatz (30, 40).
  await gm.getByRole('tab', { name: 'Szene' }).click();
  await gm.getByRole('button', { name: 'Raster ausrichten' }).click();
  const box = gm.getByRole('group', { name: 'Raster ausrichten' });
  await box.getByLabel('Felder im Rahmen').selectOption('5');
  await drag([630, 440], [1130, 940]);
  await expect.poll(async () => Math.abs((await scene()).gridSize - 100)).toBeLessThan(1);
  await expect.poll(async () => (await scene()).gridOffsetX).toBeGreaterThan(20);

  // Nachstellen auf runde Werte.
  for (const [label, value] of [
    ['Feldgröße', '100'],
    ['Nach rechts', '30'],
    ['Nach unten', '39'],
  ] as const) {
    const field = box.getByRole('textbox', { name: label });
    await field.fill(value);
    await field.blur();
    await expect(field).toHaveValue(value);
  }
  await expect
    .poll(async () => {
      const s = await scene();
      return [s.gridSize, s.gridOffsetX, s.gridOffsetY];
    })
    .toEqual([100, 30, 39]);
  await box.getByRole('button', { name: 'Nach unten: mehr' }).click();
  await expect.poll(async () => (await scene()).gridOffsetY).toBe(40);
  if (process.env.SHOT) await gm.screenshot({ path: process.env.SHOT });

  // Esc beendet; die Figur rastet auf der verschobenen Feldmitte ein.
  await gm.getByTestId('map').click({ position: { x: 5, y: 200 } });
  await gm.keyboard.press('Escape');
  await expect.poll(async () => (await state(gm)).mapTool).toBe('pan');
  await drag([1200, 900], [1005, 610]);
  await expect
    .poll(async () => Object.values((await state(gm)).tokens).map((t) => [t.x, t.y]))
    .toEqual([[980, 590]]);

  ws.close();
  await gmCtx.close();
});
