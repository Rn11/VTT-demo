import { expect, test, type Locator, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Weitere Klassenmerkmale (#212):
 * Tollkühner Angriff, Geheiligte Waffe, Zusatzwürfel ohne Knopf (Spieler am Handy).
 */

const PHONE = { width: 390, height: 844 };
const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';
const isToken = (m: Msg) => m.type === 'upsert' && m.kind === 'token';

async function fits(button: Locator) {
  await button.scrollIntoViewIfNeeded();
  const box = (await button.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
}
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
};

const weapon = (name: string) => ({
  ...{ kind: 'item', name, note: '', roll: '1d8', weapon: 'str' },
  ...{ qty: 1, uses: null, usesMax: null },
});

test('Tollkühn, Geheiligte Waffe, Zusatzwürfel', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Weitere Merkmale', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: PHONE });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const alex = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const scene = (await act({ type: 'scene.create', name: 'Arena' }, (m) => m.type === 'upsert'))
    .item as { id: string; gridSize: number };
  await act({ type: 'fog.update', sceneId: scene.id, enabled: false }, (m) => m.type === 'upsert');
  const fighter = async (name: string, x: number, owner: string | null, values: object) => {
    const { id } = (
      await act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        isSheet,
      )
    ).item as { id: string };
    const items = owner ? [weapon('Speer'), weapon('Langschwert')] : [];
    const all = { hp: 90, hpMax: 90, ac: 10, str: 16, dex: 10, prof: 2, ...values };
    await act({ type: 'character.update', id, values: all, items }, isSheet);
    const place = { type: 'token.create', sceneId: scene.id, name, assetId: null, size: 1 };
    const at = { x: (x + 0.5) * scene.gridSize, y: 4.5 * scene.gridSize };
    const made = await act(
      { ...place, ...at, color: '#aa3333', hidden: false, ownerPlayerId: owner },
      isToken,
    );
    const token = (made.item as { id: string }).id;
    await act({ type: 'token.update', id: token, characterId: id }, isToken);
    return { name, characterId: id, tokenId: token };
  };
  const kai = await fighter('Kai', 3, alex, {
    class: 'Barbar 9 / Paladin (Eid der Hingabe) 11',
    cha: 16,
  });
  const orc = await fighter('Ork', 4, null, {});
  await act(
    {
      type: 'combat.add',
      entries: [kai, orc].map((x, i) => ({ ...x, hidden: false, initiative: 20 - i })),
    },
    (m) => m.type === 'combat',
  );
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Kampf' }).click();
  const turn = player.getByTestId('turn-rolls');
  const reckless = turn.getByTestId('feature-reckless');
  await fits(reckless);
  await reckless.click();
  await expect(reckless).toBeDisabled();
  const pick = turn.getByTestId('sacred-pick');
  await fits(pick);
  await pick.selectOption('Langschwert');
  await shot(player, 'zug');
  await turn.getByTestId('caster-sacredWeapon').click();
  await expect(turn.getByTestId('sacred-on')).toContainText('Langschwert geheiligt: noch 10 Rd.');

  type Hit = { roll: { expression: string }; attack: { crit: boolean } };
  let hit: Hit | null = null;
  while (!hit?.attack.crit)
    hit = (
      await act(
        {
          type: 'dice.roll',
          expression: 'd20+10',
          label: 'Langschwert',
          as: kai.characterId,
          cost: 'reaction',
          attack: { targetIds: [orc.tokenId], damage: '1d8+3', damageType: 'slashing' },
        },
        (m) => m.type === 'message' && !!(m.item as { attack?: unknown }).attack,
      )
    ).item as Hit;
  expect(hit.roll.expression).toBe('2d20kh1+10+3');

  await player.getByRole('tab', { name: 'Protokoll' }).click();
  const log = player.getByTestId('attack-log').last();
  await expect(log.getByTestId('attack-advantage')).toContainText('tollkühner Angriff');
  await expect(log.getByTestId('extra-brutal')).toContainText('1W8');
  await expect(log.getByTestId('extra-radiant')).toContainText('2W8 (gleißend)');
  await log.getByTestId('extra-radiant').scrollIntoViewIfNeeded();
  await shot(player, 'kritisch');

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
