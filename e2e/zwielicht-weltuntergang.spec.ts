import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Mörk Borg (#170): Der Spieler am
 * Handy greift an, wehrt sich, opfert den Schild, setzt ein Omen ein und wirkt eine Kraft.
 */

const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
};
const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';
const isToken = (m: Msg) => m.type === 'upsert' && m.kind === 'token';

test('Mörk Borg: angreifen, abwehren, Omen, Schild und Kraft', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Letzte Tage', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const alex = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const scene = (await act({ type: 'scene.create', name: 'Gruft' }, (m) => m.type === 'upsert'))
    .item as { id: string; gridSize: number };
  await act({ type: 'fog.update', sceneId: scene.id, enabled: false }, (m) => m.type === 'upsert');
  const figure = async (
    name: string,
    x: number,
    owner: string | null,
    values: object,
    extra: object,
  ) => {
    const { id } = (
      await act(
        { type: 'character.create', name, templateId: 'morkborg', ownerPlayerId: owner },
        isSheet,
      )
    ).item as { id: string };
    await act({ type: 'character.update', id, values, ...extra }, isSheet);
    const token = (
      await act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#aa3333',
          x: (x + 0.5) * scene.gridSize,
          y: 4.5 * scene.gridSize,
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        },
        isToken,
      )
    ).item as { id: string };
    await act({ type: 'token.update', id: token.id, characterId: id }, isToken);
    return { id, token: token.id };
  };
  // Gewandtheit −30: Die Abwehr misslingt, außer bei einer natürlichen 20.
  const grim = await figure(
    'Grim',
    3,
    alex,
    {
      hp: 9,
      hpMax: 9,
      weapon: 'Flegel W8',
      strength: 1,
      agility: -30,
      presence: 30,
      omens: 9,
      powersLeft: 9,
      shield: true,
      armorTier: 1,
    },
    {
      items: [
        {
          kind: 'ability',
          name: 'Schwarze Flamme',
          level: 1,
          qty: 1,
          note: '',
          roll: '1d8',
          uses: null,
          usesMax: null,
        },
      ],
    },
  );
  const ghoul = await figure(
    'Ghul',
    4,
    null,
    { hp: 9, hpMax: 9, morale: 7 },
    { quickRolls: [{ label: 'Biss ⚔', expression: '1d6+4' }] },
  );

  // Der Ghul beißt: Der Spieler wehrt sich im Protokoll, notfalls noch einmal.
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  const defend = player.getByTestId('mb-defend');
  const shield = player.getByTestId('mb-shield');
  await expect(async () => {
    // Kam nur der Klick zu spät, steht der letzte Biss noch offen: kein zweiter dazu.
    if ((await defend.count()) === 0)
      await act(
        { type: 'mb.attack', as: ghoul.id, label: 'Biss', targetId: grim.token },
        (m) => m.type === 'message',
      );
    await defend.last().click({ timeout: 2000 });
    await expect(shield).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expect(defend).toHaveCount(0);
  await expect(player.getByTestId('mb-notes').last()).toContainText('DR 12');
  await shot(player, 'abwehr');
  await player.getByTestId('mb-omen-less').click();
  await expect(player.getByTestId('mb-omens-used')).toContainText('Schaden weniger');
  await shield.click();
  await expect(player.getByTestId('mb-notes').last()).toContainText('Schild geopfert');
  await expect(player.getByTestId('mb-actions')).toHaveCount(0);

  // Bogen: Kraft wirken; nur eine natürliche 1 misslingt.
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Grim' }).click();
  await expect(player.getByTestId('mb-status')).toContainText('Rüstung −W2');
  const cast = player.getByTestId('cast-Schwarze Flamme');
  await cast.scrollIntoViewIfNeeded();
  await expect(cast).toContainText('DR 12');
  await shot(player, 'bogen');
  await cast.getByTestId('spell-check').click();
  await player.keyboard.press('Escape');
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.getByTestId('check-log').last()).toContainText('Kraft: Schwarze Flamme');

  // Genau 0 TP: zerbrochen (am Boden, verblutend) oder tot.
  await act({ type: 'character.update', id: grim.id, values: { hp: 5 } }, isSheet);
  await act({ type: 'token.hpDelta', ids: [grim.token], delta: -5 }, isToken);
  await expect(
    player.getByText(/Grim (wird ohnmächtig|bricht sich|verliert ein Auge|verblutet|ist tot)/),
  ).toBeVisible();
  await shot(player, 'zerbrochen');

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
