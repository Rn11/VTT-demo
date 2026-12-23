import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Die SL verschließt eine Tür mit SG,
 * der Spieler rüttelt, knackt das Schloss und findet durch Suchen eine Geheimtür.
 */

type Door = { id: string; open: boolean; locked?: boolean };
type State = { scenes: Record<string, { doors: Door[] }> };
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };

const CELL = 70;
const HERO = { x: 5.5 * CELL, y: 5.5 * CELL };

const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );

test('Türen: Schloss mit SG setzen, rütteln, knacken, Geheimtür suchen', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext();
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Türen', samples: false } })
  ).json()) as { adventure: { id: string; inviteToken: string } };
  const built = await ctx.request.post(`/api/adventures/${adv.id}/maps`, {
    data: {
      name: 'Halle',
      layout: { v: 1, w: 16, h: 12, tiles: 'f'.repeat(16 * 12), doors: [], props: [], seed: 1 },
    },
  });
  const { sceneId } = (await built.json()) as { sceneId: string };
  const playerCtx = await browser.newContext();
  await playerCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const upsert = (m: { type: string }) => m.type === 'upsert';
  await act({ type: 'scene.activate', id: sceneId }, upsert);

  const gm = await ctx.newPage();
  const player = await playerCtx.newPage();
  for (const page of [gm, player]) {
    await page.goto(`/a/${adv.id}`);
    await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
    await expect(page.locator('.scene-curtain')).toHaveCount(0);
  }
  const ownerPlayerId = await player.evaluate(
    () =>
      (
        window as unknown as { __vtt: { getState(): { me: { playerId: string } } } }
      ).__vtt.getState().me.playerId,
  );
  await act(
    {
      type: 'token.create',
      sceneId,
      name: 'Alrik',
      assetId: null,
      color: '#3366aa',
      ...HERO,
      size: 1,
      hidden: false,
      ownerPlayerId,
    },
    upsert,
  );
  const doors = () =>
    player.evaluate(
      (id) =>
        (window as unknown as { __vtt: { getState(): State } }).__vtt.getState().scenes[id]!.doors,
      sceneId,
    );

  // SL zieht eine verschlossene Tür auf; der SG steht im Werkzeugfenster.
  await gm.getByRole('button', { name: 'Tür setzen' }).click();
  await gm.getByLabel('Verschlossen').check();
  await gm.getByLabel('Schloss knacken: SG').fill('1');
  await gm.getByLabel('Schloss knacken: SG').press('Enter');
  const doorX = HERO.x + CELL;
  const from = await toPage(gm, doorX, HERO.y - CELL / 2);
  const to = await toPage(gm, doorX, HERO.y + CELL / 2);
  await gm.mouse.move(from.x, from.y);
  await gm.mouse.down();
  await gm.mouse.move(to.x, to.y, { steps: 4 });
  await gm.mouse.up();
  await expect.poll(async () => (await doors()).length).toBe(1);
  expect((await doors())[0]).not.toHaveProperty('locked');
  await gm.screenshot({ path: 'test-results/tueren-sl.png' });

  // Rütteln, dann knacken.
  const handle = await toPage(player, doorX, HERO.y);
  const panel = player.getByTestId('door-panel');
  await expect(async () => {
    if (!(await panel.isVisible())) await player.mouse.click(handle.x, handle.y);
    await expect(panel).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await expect(panel.getByTestId('door-force')).toBeVisible();
  await player.screenshot({ path: 'test-results/tueren-spieler.png' });
  await panel.getByTestId('door-pick').click();
  await expect.poll(async () => (await doors())[0]!.open).toBe(true);
  await expect(panel).toBeHidden();

  // Geheimtür: erst durch Suchen sichtbar.
  await act(
    {
      type: 'walls.update',
      sceneId,
      addDoor: [HERO.x - CELL, HERO.y - 35, HERO.x - CELL, HERO.y + 35],
      doorKind: 'secret',
      doorSettings: { findDc: 1 },
    },
    upsert,
  );
  const hero = await toPage(player, HERO.x, HERO.y);
  await player.mouse.click(hero.x, hero.y);
  await player.getByTestId('door-search').click();
  await expect.poll(async () => (await doors()).length).toBe(2);
  await expect(player.getByTestId('check-outcome').last()).toHaveText('etwas gefunden');

  await player.screenshot({ path: 'test-results/tueren-gefunden.png' });
  await player.setViewportSize({ width: 390, height: 844 });
  await player.getByTestId('token-tools-toggle').click();
  await expect(player.getByTestId('door-search')).toBeInViewport({ ratio: 1 });
  // Der Knopf der Makroleiste liegt nicht darüber.
  await player.getByTestId('door-search').click({ trial: true, position: { x: 25, y: 10 } });
  await player.screenshot({ path: 'test-results/tueren-handy.png' });

  ws.close();
  await playerCtx.close();
  await ctx.close();
});
