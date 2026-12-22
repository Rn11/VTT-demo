import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Höhe und Stockwerke (#98): Die SL
 * legt ein Obergeschoss an, der Spieler hebt seine Figur an und folgt ihr auf das Stockwerk.
 */

type View = {
  adventure: { activeSceneId: string };
  viewSceneId: string;
  tokens: Record<string, { name: string; elevation?: number; sceneId: string }>;
};
const view = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<View>;
const select = (page: Page, id: string) =>
  page.evaluate(
    (x) =>
      (window as unknown as { __vtt: { getState(): { selectToken(id: string): void } } }).__vtt
        .getState()
        .selectToken(x),
    id,
  );

test('Höhe einstellen und Figur aufs Obergeschoss setzen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Turm', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const made = await act(
    { type: 'scene.create', name: 'Turm' },
    (m) => m.type === 'upsert' && m.kind === 'scene',
  );
  const sceneId = (made.item as { id: string }).id;
  const ada = (
    await act(
      {
        type: 'token.create',
        sceneId,
        name: 'Ada',
        assetId: null,
        color: '#aa3333',
        x: 1015,
        y: 665,
        size: 1,
        hidden: false,
        ownerPlayerId: playerId,
      },
      (m: Msg) => m.type === 'upsert' && m.kind === 'token',
    )
  ).item as { id: string };

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect.poll(async () => Object.keys((await view(player)).tokens)).toEqual([ada.id]);

  // Spieler steigt auf 3 m (zwei Felder), die SL sieht es.
  await select(player, ada.id);
  const chip = player.getByTestId('selected-token-chip');
  await chip.getByRole('button', { name: 'Ein Feld höher' }).click();
  await expect(chip.getByTestId('token-height')).toHaveValue('1,5');
  await chip.getByTestId('token-height').fill('3');
  await chip.getByTestId('token-height').blur();
  await expect.poll(async () => (await view(gm)).tokens[ada.id]?.elevation).toBe(2);

  // SL legt das Obergeschoss an und wechselt über die Leiste auf der Karte.
  await gm.getByRole('tab', { name: 'Szene' }).click();
  await gm.getByRole('button', { name: 'Stockwerk darüber' }).click();
  const bar = gm.getByTestId('floor-bar');
  await expect(bar).toBeVisible();
  await expect(player.getByTestId('floor-bar')).toHaveCount(0);

  await select(gm, ada.id);
  await gm.getByTestId('token-floor').selectOption({ index: 0 });
  await bar.getByRole('button', { name: /^1\. OG/ }).click();
  const upstairs = (await view(gm)).viewSceneId;
  expect(upstairs).not.toBe(sceneId);
  await expect.poll(async () => (await view(player)).adventure.activeSceneId).toBe(upstairs);
  const there = (await view(player)).tokens[ada.id]!;
  expect(there.sceneId).toBe(upstairs);
  expect(there.elevation ?? 0).toBe(0);

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
