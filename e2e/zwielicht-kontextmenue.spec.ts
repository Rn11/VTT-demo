import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL am Tablet: langes Drücken öffnet
 * das Kartenmenü; Auswahl erweitern, kopieren, einfügen,
 * verstecken, löschen; weiterziehen zeigt. Spieler: Rechtsklick, nur Signal; Z halten zeigt.
 */

type Tok = { id: string; name: string; x: number; y: number };
type State = {
  tokens: Record<string, Tok>;
  selectedTokenIds: string[];
  ping: unknown;
  pointers: Record<string, { at: { x: number; y: number } }>;
};
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, [x, y]: [number, number]) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<State>;
const places = async (page: Page) =>
  Object.fromEntries(Object.values((await state(page)).tokens).map((t) => [t.name, [t.x, t.y]]));

test('Kartenmenü: lange drücken, Auswahl erweitern, kopieren, hier einfügen, Signal', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext({ hasTouch: true });
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Menü', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const made = await act({ type: 'scene.create', name: 'Halle' }, (m) => m.type === 'upsert');
  const scene = made.item as { id: string; gridSize: number };
  await act({ type: 'fog.update', sceneId: scene.id, enabled: false }, (m) => m.type === 'upsert');
  const g = scene.gridSize;
  const at = (col: number, row: number): [number, number] => [(col + 0.5) * g, (row + 0.5) * g];
  for (const [name, col, row] of [
    ['Ork', 4, 4],
    ['Troll', 6, 5],
  ] as const) {
    const [x, y] = at(col, row);
    await act(
      {
        type: 'token.create',
        sceneId: scene.id,
        name,
        assetId: null,
        color: '#aa3333',
        x,
        y,
        size: 1,
        hidden: false,
        ownerPlayerId: null,
      },
      (m) => m.type === 'upsert' && m.kind === 'token',
    );
  }

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  for (const page of [gm, player]) {
    await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
    await expect.poll(async () => Object.keys((await state(page)).tokens).length).toBe(2);
  }

  const cdp = await gmCtx.newCDPSession(gm);
  const menu = gm.getByRole('menu', { name: 'Menü der Karte' });
  const item = (name: string | RegExp) => menu.getByRole('menuitem', { name });
  /** Finger auflegen, leicht zittern, warten bis das Menü da ist, loslassen. */
  const hold = async (spot: [number, number]) => {
    const { x, y } = await toPage(gm, spot);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + 5, y: y + 3 }],
    });
    await expect(menu).toBeVisible();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(menu).toBeVisible();
  };

  // Erste Figur antippen, zweite lange drücken und zur Auswahl nehmen.
  const ork = await toPage(gm, at(4, 4));
  await gm.touchscreen.tap(ork.x, ork.y);
  await expect.poll(async () => (await state(gm)).selectedTokenIds.length).toBe(1);
  await expect(menu).toBeHidden();
  await hold(at(6, 5));
  await item('Zur Auswahl hinzufügen').tap();
  await expect(menu).toBeHidden();
  await expect.poll(async () => (await state(gm)).selectedTokenIds.length).toBe(2);

  // Gruppe kopieren und auf freier Fläche einfügen; die gedrückte Figur steht am Finger.
  await hold(at(6, 5));
  await item('Kopieren (2)').tap();
  await hold(at(12, 8));
  await item('Hier einfügen').tap();
  await expect
    .poll(() => places(player))
    .toEqual({ Ork: at(4, 4), Troll: at(6, 5), 'Ork 2': at(10, 7), 'Troll 2': at(12, 8) });

  // Spieler: Rechtsklick bietet nur das Signal, Escape schließt.
  const pMenu = player.getByRole('menu', { name: 'Menü der Karte' });
  const spot = await toPage(player, at(4, 4));
  await player.mouse.click(spot.x, spot.y, { button: 'right' });
  await expect(pMenu.getByRole('menuitem')).toHaveText(['Signal setzen']);
  await player.keyboard.press('Escape');
  await expect(pMenu).toBeHidden();
  await player.mouse.click(spot.x, spot.y, { button: 'right' });
  await pMenu.getByRole('menuitem', { name: 'Signal setzen' }).click();
  await expect
    .poll(async () => (await state(gm)).ping)
    .toMatchObject({ x: at(4, 4)[0], y: at(4, 4)[1] });

  // Rechts gezogen verschiebt die Karte ohne Menü.
  await player.mouse.move(spot.x, spot.y);
  await player.mouse.down({ button: 'right' });
  await player.mouse.move(spot.x + 60, spot.y + 40, { steps: 4 });
  await player.mouse.up({ button: 'right' });
  await expect.poll(async () => (await toPage(player, at(4, 4))).x).toBeCloseTo(spot.x + 60, 0);
  await expect(pMenu).toBeHidden();

  // Zeigestock: Spieler hält Z, die SL sieht den Zeiger, bis er loslässt.
  const near = (page: Page, from: string, [x, y]: [number, number]) =>
    expect
      .poll(async () => {
        const p = (await state(page)).pointers[from]?.at;
        return p ? Math.hypot(p.x - x, p.y - y) : Infinity;
      })
      .toBeLessThan(3);
  const pointing = async (page: Page) => Object.keys((await state(page)).pointers);
  const target = await toPage(player, at(8, 6));
  await player.mouse.move(target.x, target.y);
  await player.keyboard.down('z');
  await expect.poll(() => pointing(gm)).toHaveLength(1);
  const [from = ''] = await pointing(gm);
  await near(gm, from, at(8, 6));
  const next = await toPage(player, at(9, 7));
  await player.mouse.move(next.x, next.y, { steps: 5 });
  await near(gm, from, at(9, 7));
  await player.keyboard.up('z');
  await expect.poll(() => pointing(gm)).toEqual([]);

  // Finger halten und weiterziehen: Menü geht zu, die Spieler sehen den Zeiger der SL.
  const start = await toPage(gm, at(12, 5));
  const end = await toPage(gm, at(10, 5));
  const touch = (type: 'touchStart' | 'touchMove', p: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [p] });
  await touch('touchStart', start);
  await expect(menu).toBeVisible();
  await touch('touchMove', { x: (start.x + end.x) / 2, y: end.y });
  await touch('touchMove', end);
  await expect(menu).toBeHidden();
  await near(player, 'gm', at(10, 5));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => pointing(player)).toEqual([]);

  // Ork und Troll sind noch gemeinsam gewählt: verstecken, zeigen und löschen gilt für beide.
  const names = async (page: Page) => Object.keys(await places(page)).sort();
  await hold(at(4, 4));
  await item('Vor Spielern verstecken (2)').tap();
  await expect.poll(() => names(player)).toEqual(['Ork 2', 'Troll 2']);
  await hold(at(4, 4));
  await item('Den Spielern zeigen (2)').tap();
  await expect.poll(() => names(player)).toEqual(['Ork', 'Ork 2', 'Troll', 'Troll 2']);
  gm.once('dialog', (d) => void d.accept());
  await hold(at(4, 4));
  await item('Löschen (2)').tap();
  await expect.poll(() => names(gm)).toEqual(['Ork 2', 'Troll 2']);
  await hold(at(12, 8));
  await item('Bearbeiten').tap();
  await expect(gm.getByRole('tab', { name: 'Szene' })).toHaveAttribute('aria-selected', 'true');

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
