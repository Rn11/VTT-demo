import { expect, test, type Locator, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Regelstand 2024.
 * Rest der Kampfmerkmale (#240) am Handy: Initiative tauschen, Taktischer Meister, Wilder
 * Angreifer, Göttlicher Funke.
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

const plain = { qty: 1, uses: null, usesMax: null };
const WEAPONS = ['Langschwert'].map((name) => ({
  ...plain,
  kind: 'item',
  name,
  note: '',
  roll: '1d8',
  weapon: 'finesse',
}));

test('Rest der Kampfmerkmale 2024', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Kampfmerkmale', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: PHONE });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const alex = snapshot.players.find((p) => p.name === 'Alex')!.id;
  await act({ type: 'edition.set', edition: '2024' }, (m) => m.type === 'upsert');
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
    const items = owner ? WEAPONS : [];
    const all = { hp: 90, hpMax: 90, ac: 14, str: 16, dex: 10, prof: 2, ...values };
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
    class: 'Kämpfer 9 / Kleriker 2',
    features: 'Wachsam, Wilder Angreifer',
    wis: 14,
  });
  const mira = await fighter('Mira', 2, alex, {});
  const orc = await fighter('Ork', 4, null, { con: 1 });
  await act(
    {
      type: 'combat.add',
      entries: [mira, kai, orc].map((x, i) => ({ ...x, hidden: false, initiative: 20 - i })),
    },
    (m) => m.type === 'combat',
  );

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Kampf' }).click();
  const swap = player.getByTestId('swap-initiative').getByRole('button');
  await fits(swap);
  await shot(player, 'tauschen');
  await swap.click();
  // Einmal je Wurf: Danach ist der Knopf weg.
  await expect(player.getByTestId('swap-initiative')).toHaveCount(0);
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');

  const spark = player.getByTestId('caster-divineSpark');
  await expect(spark).toBeVisible();
  await fits(player.getByTestId('spark-mode'));
  await shot(player, 'zug');

  type Roll = { attack: { targets: { outcome: string }[] } };
  for (;;) {
    const m = await act(
      {
        type: 'dice.roll',
        expression: 'd20+9',
        label: 'Langschwert',
        as: kai.characterId,
        cost: 'reaction',
        attack: { targetIds: [orc.tokenId], damage: '1d8+3', damageType: 'slashing' },
      },
      (x) => x.type === 'message' && !!(x.item as Partial<Roll>).attack,
    );
    if ((m.item as Roll).attack.targets[0]!.outcome === 'hit') break;
  }
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await fits(player.getByTestId('mastery-swapSlow').last());
  await shot(player, 'treffer');
  await player.getByTestId('boost-savage').last().click();
  await expect(player.getByTestId('boost-savage')).toHaveCount(0);
  await player.getByTestId('mastery-swapSlow').last().click();
  await expect(player.getByTestId('mastery-swapSlow')).toHaveCount(0);
  await player.getByRole('tab', { name: 'Kampf' }).click();
  await expect(player.getByTestId('mark-slow').first()).toBeVisible();
  await expect(player.getByTestId('mark-sap')).toHaveCount(0);

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
