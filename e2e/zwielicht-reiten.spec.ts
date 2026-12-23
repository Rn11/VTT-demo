import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL gibt ein Pferd frei, der Spieler
 * steigt per Kartenmenü auf, zieht das Pferd (Reiter kommt mit) und steigt wieder ab.
 */

type Tok = { id: string; name: string; x: number; y: number; carrier?: string };
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, [x, y]: [number, number]) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
const tokens = async (page: Page) => {
  const list = await page.evaluate(() =>
    Object.values(
      (
        window as unknown as { __vtt: { getState(): { tokens: Record<string, unknown> } } }
      ).__vtt.getState().tokens,
    ),
  );
  return Object.fromEntries((list as Tok[]).map((t) => [t.name, t]));
};

test('Reiten: freigeben, aufsteigen, gemeinsam ziehen, absteigen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Reiten', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const made = await act({ type: 'scene.create', name: 'Weide' }, (m) => m.type === 'upsert');
  const scene = made.item as { id: string; gridSize: number };
  await act({ type: 'fog.update', sceneId: scene.id, enabled: false }, (m) => m.type === 'upsert');
  await player.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const playerId = await player.evaluate(
    () =>
      (
        window as unknown as { __vtt: { getState(): { me: { playerId: string } } } }
      ).__vtt.getState().me.playerId,
  );
  const g = scene.gridSize;
  const create = async (name: string, x: number, y: number, size: number, owner: string | null) =>
    (
      await act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: owner ? '#3366aa' : '#8a5a2b',
          x: x * g,
          y: y * g,
          size,
          hidden: false,
          ownerPlayerId: owner,
        },
        (m) => m.type === 'upsert' && m.kind === 'token',
      )
    ).item as Tok;
  await create('Ada', 3.5, 4.5, 1, playerId);
  const horse = await create('Pferd', 5, 5, 2, null);
  await expect.poll(async () => Object.keys(await tokens(player)).length).toBe(2);

  const menu = player.getByRole('menu', { name: 'Menü der Karte' });
  const press = async (x: number, y: number) => {
    const p = await toPage(player, [x * g, y * g]);
    await player.mouse.click(p.x, p.y, { button: 'right' });
    await expect(menu).toBeVisible();
  };
  // Nicht freigegeben: kein Eintrag.
  await press(5, 5);
  await expect(menu.getByRole('menuitem', { name: 'Aufsteigen' })).toHaveCount(0);
  await player.keyboard.press('Escape');

  // SL gibt das Pferd im Reiter „Szene“ frei.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect.poll(async () => Object.keys(await tokens(gm)).length).toBe(2);
  const at = await toPage(gm, [5 * g, 5 * g]);
  await gm.mouse.click(at.x, at.y);
  await gm.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  // Häkchen folgt der Antwort des Servers, daher click statt check.
  await gm.getByRole('checkbox', { name: 'Reittier/Fahrzeug' }).click();

  await expect
    .poll(async () => (await tokens(player)).Pferd as unknown)
    .toMatchObject({ rideable: true });
  await press(5, 5);
  await menu.getByRole('menuitem', { name: 'Aufsteigen' }).click();
  await expect.poll(async () => (await tokens(player)).Ada!.carrier).toBe(horse.id);

  // Pferd am Rand greifen (in der Mitte sitzt Ada) und drei Felder nach rechts ziehen.
  const from = await toPage(player, [5 * g, 5.75 * g]);
  const to = await toPage(player, [8 * g, 5.75 * g]);
  await player.mouse.move(from.x, from.y);
  await player.mouse.down();
  await player.mouse.move((from.x + to.x) / 2, to.y, { steps: 5 });
  await player.mouse.move(to.x, to.y, { steps: 5 });
  await player.mouse.up();
  await expect
    .poll(async () => {
      const { Ada, Pferd } = await tokens(gm);
      return [Ada!.x, Ada!.y, Pferd!.x, Pferd!.y];
    })
    .toEqual([8 * g, 5 * g, 8 * g, 5 * g]);

  // Ada antippen und über das Figurenfeld absteigen.
  await player.waitForTimeout(600);
  const ada = await toPage(player, [8 * g, 5 * g]);
  await player.mouse.click(ada.x, ada.y);
  await expect(player.getByTestId('token-carrier')).toContainText('getragen von Pferd');
  await player.getByTestId('token-carrier').getByRole('button', { name: 'Absteigen' }).click();
  await expect.poll(async () => (await tokens(gm)).Ada!.carrier).toBeUndefined();
  const { Ada } = await tokens(gm);
  expect(Math.max(Math.abs(Ada!.x - 8 * g), Math.abs(Ada!.y - 5 * g))).toBe(1.5 * g);

  ws.close();
  await Promise.all([gmCtx.close(), pCtx.close()]);
});
