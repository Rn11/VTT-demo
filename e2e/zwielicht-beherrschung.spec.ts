import { expect, test, type Locator, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Regelstand 2024 (#220):
 * Waffenbeherrschung und Raffinierter Schlag am Treffer (Spieler am Handy), Marke in der Zugleiste.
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
const WEAPONS = ['Streitaxt', 'Glefe', 'Langschwert'].map((name) => ({
  ...plain,
  kind: 'item',
  name,
  note: '',
  roll: '1d8',
  weapon: 'finesse',
}));

test('Waffenbeherrschung 2024 am Treffer', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Regelstand 2024', samples: false },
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
    class: 'Kämpfer 1 / Schurke 5 / Paladin 2',
    slotMax1: 2,
    slotMax2: 1,
  });
  const orc = await fighter('Ork', 4, null, { con: 1 });
  await act(
    {
      type: 'combat.add',
      entries: [kai, orc].map((x, i) => ({ ...x, hidden: false, initiative: 20 - i })),
    },
    (m) => m.type === 'combat',
  );
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');

  type Roll = { attack: { targets: { outcome: string }[] } };
  const until = async (msg: Msg, ok: (outcome: string) => boolean) => {
    for (;;) {
      const m = await act(msg, (x) => x.type === 'message' && !!(x.item as Partial<Roll>).attack);
      if (ok((m.item as Roll).attack.targets[0]!.outcome)) return;
    }
  };
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  const swing = (label: string, ok: (outcome: string) => boolean) =>
    until(
      {
        type: 'dice.roll',
        expression: '2d20kh1+4',
        label,
        as: kai.characterId,
        cost: 'reaction',
        attack: { targetIds: [orc.tokenId], damage: '1d8+3', damageType: 'slashing' },
      },
      ok,
    );
  await swing('Streitaxt', (o) => o === 'hit');
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  const topple = player.getByTestId('mastery-topple').last();
  await fits(topple);
  await expect(player.getByTestId('strike-slot').last()).toHaveValue('0');
  await fits(player.getByTestId('cunning-trip').last());
  await shot(player, 'treffer');
  await player.getByTestId('cunning-trip').last().check();
  await expect(player.getByTestId('strike-sneak').last()).toContainText('+2W6');
  await player.getByTestId('strike-smite').last().click();
  await expect(player.getByTestId('extra-smite')).toContainText('2W8');
  await topple.click();
  await expect(player.getByTestId('save-log')).toBeVisible();

  await swing('Glefe', (o) => o === 'miss');
  await expect(player.getByTestId('attack-graze')).toContainText('3');
  await swing('Langschwert', (o) => o === 'hit');
  await player.getByRole('tab', { name: 'Kampf' }).click();
  await expect(player.getByTestId('mark-sap').first()).toBeVisible();
  await shot(player, 'marke');

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await expect(gm.getByTestId('attack-graze').last()).toBeVisible();
  await shot(gm, 'leitung');

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
