import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Die SL stellt SG im Formular ein;
 * der Spieler knackt eine Truhe, findet eine Falle, entschärft sie und bricht in eine Fallgrube ein.
 */

type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
type Region = { id: string; effect: string; visible: boolean; disarm?: true; pit?: object };
type State = {
  me: { playerId: string };
  tokens: Record<string, { x: number; conditions: string[] }>;
  scenes: Record<string, { regions: Region[]; loot: { state: string }[] }>;
};

const CELL = 70;
const mid = (n: number) => (n + 0.5) * CELL;
const cell = (x: number, y: number) => {
  const [x0, y0] = [x * CELL, y * CELL];
  return [x0, y0, x0 + CELL, y0, x0 + CELL, y0 + CELL, x0, y0 + CELL];
};

const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<State>;

test('Truhe knacken, Falle finden und entschärfen, Fallgrube', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext();
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Truhen', samples: false } })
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
  const upsert = (m: Msg) => m.type === 'upsert';
  await act({ type: 'scene.activate', id: sceneId }, upsert);
  const gm = await ctx.newPage();
  const player = await playerCtx.newPage();
  for (const page of [gm, player]) {
    await page.goto(`/a/${adv.id}`);
    await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
    await expect(page.locator('.scene-curtain')).toHaveCount(0);
  }
  const hero = (
    await act(
      {
        ...{ type: 'token.create', sceneId, name: 'Alrik', assetId: null, color: '#3366aa' },
        ...{ x: mid(5), y: mid(5), size: 1, hidden: false },
        ownerPlayerId: (await state(player)).me.playerId,
      },
      (m: Msg) => m.type === 'upsert' && m.kind === 'token',
    )
  ).item as { id: string };
  const seen = async (page: Page) => (await state(page)).scenes[sceneId]!;

  // SL legt eine Truhe ab: verschlossen, SG 1.
  await gm.getByRole('button', { name: 'Beute ablegen' }).click();
  const spot = await toPage(gm, mid(5), mid(4));
  await gm.mouse.click(spot.x, spot.y);
  const editor = gm.getByTestId('loot-panel');
  await editor.getByLabel('Für Spieler').selectOption('closed');
  await editor.getByLabel('Schloss knacken: SG').fill('1');
  await gm.screenshot({ path: 'test-results/truhe-sl.png' });
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(async () => (await seen(player)).loot.map((l) => l.state)).toEqual(['closed']);

  const chest = await toPage(player, mid(5), mid(4));
  const panel = player.getByTestId('loot-panel');
  await expect(async () => {
    if (!(await panel.isVisible())) await player.mouse.click(chest.x, chest.y);
    await expect(panel).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await expect(panel.getByTestId('loot-force')).toHaveCount(0);
  await player.screenshot({ path: 'test-results/truhe-spieler.png' });
  await panel.getByTestId('loot-pick').click();
  await expect.poll(async () => (await seen(player)).loot[0]!.state).toBe('open');
  await player.keyboard.press('Escape');

  // Verborgene Falle: Spieler sieht sie erst nach dem Suchen, dann der Knopf zum Entschärfen.
  const base = { visible: false, trap: null, targetId: null, soundId: null, volume: 1 };
  const trap = {
    ...{ ability: 'dex', dc: 13, half: true, damage: '', damageType: null, once: true },
    ...{ armed: true, findDc: 1, disarmDc: 1 },
  };
  await act(
    {
      type: 'region.save',
      sceneId,
      region: { ...base, name: 'Pfeile', points: cell(6, 5), effect: 'trap', trap },
    },
    upsert,
  );
  const token = await toPage(player, mid(5), mid(5));
  await player.mouse.click(token.x, token.y);
  await expect(player.getByTestId('door-search')).toBeVisible();
  await expect(player.getByTestId('trap-disarm')).toHaveCount(0);
  expect((await seen(player)).regions).toEqual([]);
  await player.getByTestId('door-search').click();
  await expect(player.getByTestId('trap-disarm')).toBeVisible();
  await player.screenshot({ path: 'test-results/falle-spieler.png' });
  await player.getByTestId('trap-disarm').click();
  await expect(player.getByTestId('trap-disarm')).toHaveCount(0);
  await expect(player.getByTestId('check-outcome').last()).toHaveText('Erfolg');

  // Fallgrube: SL macht aus einer Öffnung per Haken eine verborgene Grube.
  await act(
    {
      type: 'region.save',
      sceneId,
      region: {
        ...base,
        name: 'Grube',
        points: cell(5, 7),
        effect: 'opening',
        visible: true,
        fall: 4,
      },
    },
    upsert,
  );
  await expect.poll(async () => (await seen(player)).regions.length).toBe(2);
  await gm.getByRole('button', { name: 'Regionen' }).click();
  await gm.getByTestId('region-pick').selectOption({ label: 'Grube · Öffnung im Boden' });
  await gm.getByTestId('region-pit').click();
  await expect.poll(async () => (await seen(player)).regions.length).toBe(1);
  // SG 40: der Rettungswurf misslingt sicher.
  await gm.getByLabel('SG', { exact: true }).fill('40');
  await gm.getByLabel('SG', { exact: true }).blur();
  await expect
    .poll(async () => (await seen(gm)).regions.find((r) => r.effect === 'opening')?.pit)
    .toMatchObject({ dc: 40 });
  await gm.screenshot({ path: 'test-results/grube-sl.png' });
  await act({ type: 'token.move', id: hero.id, x: mid(5), y: mid(9) }, upsert);
  await expect
    .poll(async () => (await state(player)).tokens[hero.id])
    .toMatchObject({ y: mid(7), conditions: ['prone'] });
  await expect(player.getByText(/Der Boden gibt nach/).first()).toBeVisible();
  await player.screenshot({ path: 'test-results/grube-spieler.png' });

  ws.close();
  await playerCtx.close();
  await ctx.close();
});
