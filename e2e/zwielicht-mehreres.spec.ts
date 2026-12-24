import sharp from 'sharp';
import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL am Tablet wählt Figur, Objekt und
 * Licht mit einem Rahmen, zieht, kopiert, sperrt und löscht sie gemeinsam (je ein Schritt zurück);
 * dazu das Kartenmenü an Objekt, Licht und Tür.
 */

type Spot = { x: number; y: number };
type SceneState = {
  props: (Spot & { visible: boolean; locked: boolean })[];
  lights: (Spot & { on: boolean })[];
  doors: { open: boolean; locked?: boolean }[];
};
type State = {
  tokens: Record<string, Spot & { sceneId: string }>;
  scenes: Record<string, SceneState>;
  selectedTokenIds: string[];
  picks: { props: string[]; lights: string[] } | null;
  propId: string | null;
};
type MapHelper = { worldToPage(x: number, y: number): Spot };
const toPage = (page: Page, [x, y]: readonly [number, number]) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<State>;

test('Mehreres auf einmal: Rahmen, ziehen, kopieren, sperren, löschen, Menü an Objekt und Tür', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ hasTouch: true });
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Mehreres', samples: false } })
  ).json()) as { adventure: { id: string } };
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const isScene = (m: { type: string; kind?: string }) => m.type === 'upsert' && m.kind === 'scene';
  const scene = (await act({ type: 'scene.create', name: 'Lager' }, isScene)).item as {
    id: string;
    gridSize: number;
  };
  const sceneId = scene.id;
  await act({ type: 'fog.update', sceneId, enabled: false }, isScene);
  const g = scene.gridSize;
  const at = (col: number, row: number) => [(col + 0.5) * g, (row + 0.5) * g] as const;
  const xy = (col: number, row: number) => ({ x: at(col, row)[0], y: at(col, row)[1] });
  const buffer = await sharp({
    create: { width: 100, height: 100, channels: 3, background: '#7a5a34' },
  })
    .png()
    .toBuffer();
  const file = { name: 'Kiste.png', mimeType: 'image/png', buffer };
  const up = await ctx.request.post(`/api/adventures/${adv.id}/assets`, { multipart: { file } });
  const { asset } = (await up.json()) as { asset: { id: string } };
  await act(
    {
      ...{ type: 'token.create', sceneId, name: 'Ork', assetId: null, color: '#aa3333' },
      ...{ ...xy(4, 4), size: 1, hidden: false, ownerPlayerId: null },
    },
    (m) => m.type === 'upsert' && m.kind === 'token',
  );
  await act({ type: 'prop.add', sceneId, assetId: asset.id, ...xy(6, 4) }, isScene);
  const look = { kind: 'torch', radius: 4, color: '#ffa64d', flicker: false };
  await act({ type: 'light.add', sceneId, ...xy(4, 6), look }, isScene);
  const door = [14 * g, 3 * g, 14 * g, 5 * g];
  await act({ type: 'walls.update', sceneId, addDoor: door }, isScene);

  const gm = await ctx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect(gm.locator('.scene-curtain')).toHaveCount(0);
  await expect.poll(async () => Object.keys((await state(gm)).tokens).length).toBe(1);

  const here = async () => (await state(gm)).scenes[sceneId]!;
  const round = (list: readonly Spot[]) => list.map(({ x, y }) => [Math.round(x), Math.round(y)]);
  const places = async () => {
    const s = await state(gm);
    const { props, lights } = s.scenes[sceneId]!;
    return [Object.values(s.tokens), props, lights].map(round);
  };
  const drag = async (from: readonly [number, number], to: readonly [number, number]) => {
    const [a, b] = [await toPage(gm, from), await toPage(gm, to)];
    await gm.mouse.move(a.x, a.y);
    await gm.mouse.down();
    await gm.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    await gm.mouse.move(b.x, b.y, { steps: 4 });
    await gm.mouse.up();
  };
  const menu = gm.getByRole('menu', { name: 'Menü der Karte' });
  const item = (name: string | RegExp) => menu.getByRole('menuitem', { name });
  const rightClick = async (spot: readonly [number, number]) => {
    const p = await toPage(gm, spot);
    await gm.mouse.click(p.x, p.y, { button: 'right' });
    await expect(menu).toBeVisible();
  };
  const start = [[[...at(4, 4)]], [[...at(6, 4)]], [[...at(4, 6)]]];

  // Rahmen um alle drei, an der Kiste gezogen: Figur und Licht kommen mit, ein Schritt zurück.
  await gm.getByRole('button', { name: 'Figuren auswählen (Rahmen)' }).click();
  await drag([3 * g, 3 * g], [8 * g, 8 * g]);
  const chosen = async () => {
    const s = await state(gm);
    return [s.selectedTokenIds.length, s.picks?.props.length, s.picks?.lights.length];
  };
  await expect.poll(chosen).toEqual([1, 1, 1]);
  await gm.screenshot({ path: 'test-results/mehreres-sl.png' });
  await gm.keyboard.press('Escape');
  await drag(at(6, 4), at(8, 5));
  const moved = [[[...at(6, 5)]], [[...at(8, 5)]], [[...at(6, 7)]]];
  await expect.poll(places).toEqual(moved);
  await gm.keyboard.press('Control+z');
  await expect.poll(places).toEqual(start);

  // Gemeinsam kopieren und einfügen, ein Schritt zurück.
  await gm.keyboard.press('Control+c');
  const target = await toPage(gm, at(9, 8));
  await gm.mouse.move(target.x, target.y);
  await gm.keyboard.press('Control+v');
  await expect.poll(async () => (await places()).map((l) => l.length)).toEqual([2, 2, 2]);
  expect((await places())[1]![1]).toEqual([...at(11, 8)]);
  await gm.keyboard.press('Control+z');
  await expect.poll(places).toEqual(start);

  // Menü an der Kiste gilt für die ganze Auswahl.
  await rightClick(at(6, 4));
  await item('Sperren (2)').click();
  await expect.poll(async () => (await here()).props[0]!.locked).toBe(true);
  await rightClick(at(6, 4));
  await item('Entsperren (2)').click();
  await expect.poll(async () => (await here()).props[0]!.locked).toBe(false);
  await rightClick(at(6, 4));
  await item('Licht löschen').click();
  await expect.poll(async () => (await here()).lights[0]!.on).toBe(false);
  gm.once('dialog', (d) => void d.accept());
  await rightClick(at(6, 4));
  await item('Löschen (3)').click();
  await expect.poll(places).toEqual([[], [], []]);
  await gm.keyboard.press('Control+z');
  await expect.poll(places).toEqual(start);

  // Ohne Figur gezogen: Esc bricht ab, Loslassen verschiebt nichts; danach zieht die Kiste allein.
  await gm.keyboard.down('Shift');
  await drag([5.3 * g, 3 * g], [8 * g, 5.4 * g]);
  await gm.keyboard.up('Shift');
  await expect.poll(async () => (await state(gm)).picks?.props.length).toBe(1);
  const [from, to] = [await toPage(gm, at(6, 4)), await toPage(gm, at(9, 4))];
  await gm.mouse.move(from.x, from.y);
  await gm.mouse.down();
  await gm.mouse.move(to.x, to.y, { steps: 4 });
  await gm.keyboard.press('Escape');
  await gm.mouse.up();
  await drag(at(6, 4), at(9, 4));
  await expect.poll(async () => (await places())[1]).toEqual([[...at(9, 4)]]);
  await gm.keyboard.press('Control+z');
  await expect.poll(places).toEqual(start);
  const free = await toPage(gm, at(10, 10));
  await gm.mouse.click(free.x, free.y);

  // Einzeln: nichts ausgewählt, Menü gilt nur für die Kiste.
  await rightClick(at(6, 4));
  await item('Vor Spielern verstecken').click();
  await expect.poll(async () => (await here()).props[0]!.visible).toBe(false);
  expect(Object.values((await state(gm)).tokens)[0]).toMatchObject({ hidden: false });

  // Tür mit dem Finger: antippen öffnet, langes Drücken öffnet nur das Menü.
  const handle = await toPage(gm, [14 * g, 4 * g]);
  const isOpen = async () => (await here()).doors[0]!.open;
  await gm.touchscreen.tap(handle.x, handle.y);
  await expect.poll(isOpen).toBe(true);
  const cdp = await ctx.newCDPSession(gm);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [handle] });
  await expect(item('Schließen')).toBeVisible();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  expect(await isOpen()).toBe(true);
  await item('Schließen').tap();
  await expect.poll(isOpen).toBe(false);
  await rightClick([14 * g, 4 * g]);
  await item('Sperren').click();
  await expect.poll(async () => (await here()).doors[0]!.locked).toBe(true);

  // Bearbeiten öffnet das Werkzeug mit der Kiste.
  await rightClick(at(6, 4));
  await item('Bearbeiten').click();
  await expect(gm.getByTestId('prop-tools')).toBeVisible();
  expect((await state(gm)).propId).not.toBeNull();

  ws.close();
  await ctx.close();
});
