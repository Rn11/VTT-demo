import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Ein Oger schlägt 3 m weit: Der
 * Spieler zieht seine Figur weg, der Hinweis kommt erst beim Verlassen der 3 m und die SL führt
 * den passenden Angriff aus.
 */

type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
type Id = { id: string };

const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );

test('Gelegenheitsangriff mit 3 m Reichweite', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const { adventure: adv } = (await (
    await gmCtx.request.post('/api/adventures', { data: { name: 'Reichweite', samples: false } })
  ).json()) as { adventure: { id: string; inviteToken: string } };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const upsert = (kind: string) => (m: { type: string; kind?: string }) =>
    m.type === 'upsert' && m.kind === kind;
  const scene = (await act({ type: 'scene.create', name: 'Brücke' }, upsert('scene')))
    .item as Id & { gridSize: number };
  await act({ type: 'fog.update', sceneId: scene.id, enabled: false }, upsert('scene'));
  await player.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const playerId = await player.evaluate(
    () =>
      (
        window as unknown as { __vtt: { getState(): { me: { playerId: string } } } }
      ).__vtt.getState().me.playerId,
  );
  const g = scene.gridSize;

  /** Bogen mit einem Nahkampfangriff und Figur dazu. */
  const fighter = async (name: string, owner: string | null, x: number, reach: number) => {
    const sheet = (
      await act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        upsert('character'),
      )
    ).item as Id;
    await act(
      {
        type: 'character.update',
        id: sheet.id,
        values: { hp: 30, hpMax: 30, ac: 12, speed: 9 },
        quickRolls: [
          { label: 'Faust', expression: 'd20+2', range: { melee: 1.5 } },
          { label: 'Keule', expression: 'd20+6', range: { melee: reach } },
        ],
      },
      upsert('character'),
    );
    const token = (
      await act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: owner ? '#3366aa' : '#8a5a2b',
          x: x * g,
          y: 4.5 * g,
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        },
        upsert('token'),
      )
    ).item as Id;
    await act({ type: 'token.update', id: token.id, characterId: sheet.id }, upsert('token'));
    return { name, tokenId: token.id, characterId: sheet.id, hidden: false };
  };
  const ada = await fighter('Ada', playerId, 5.5, 1.5);
  const ogre = await fighter('Oger', null, 4.5, 3);
  const isCombat = (m: { type: string }) => m.type === 'combat';
  await act(
    {
      type: 'combat.add',
      entries: [
        { ...ada, initiative: 20 },
        { ...ogre, initiative: 5 },
      ],
    },
    isCombat,
  );
  await act({ type: 'combat.start' }, isCombat);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const drag = async (fromX: number, toX: number) => {
    const from = await toPage(player, fromX * g, 4.5 * g);
    const to = await toPage(player, toX * g, 4.5 * g);
    await player.mouse.move(from.x, from.y);
    await player.mouse.down();
    await player.mouse.move(to.x, to.y, { steps: 6 });
    await player.mouse.up();
  };
  const moved = () =>
    player.evaluate(
      (id) =>
        (
          window as unknown as {
            __vtt: { getState(): { tokens: Record<string, { x: number }> } };
          }
        ).__vtt.getState().tokens[id]!.x,
      ada.tokenId,
    );
  const strike = gm.getByTestId('opportunity-attack');

  // Ein Feld zurück: Nur die Faust (1,5 m) verliert ihr Ziel.
  await drag(5.5, 6.5);
  await expect.poll(moved).toBe(6.5 * g);
  await expect(strike).toHaveCount(1);
  await expect(strike.first()).toHaveAttribute('title', 'Faust');
  // Noch ein Feld: Jetzt endet auch die Reichweite der Keule.
  await player.waitForTimeout(600);
  await drag(6.5, 7.5);
  await expect(strike).toHaveCount(2);
  await expect(strike.last()).toHaveAttribute('title', 'Keule');
  await strike.last().click();
  await expect(gm.getByText('Keule · Gelegenheitsangriff').first()).toBeVisible();

  ws.close();
  await Promise.all([gmCtx.close(), pCtx.close()]);
});
