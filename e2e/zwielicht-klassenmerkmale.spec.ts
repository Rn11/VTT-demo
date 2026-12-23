import { expect, test, type Locator, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Klassenmerkmale im Kampf (#187):
 * Kampfrausch am Zug, Hinterhältiger Angriff und Niederstrecken am Treffer (Spieler am Handy),
 * die SL wendet die Summe an.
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
const RAPIER = { ...plain, kind: 'item', name: 'Rapier', note: '', roll: '1d8', weapon: 'finesse' };
const RAGE = { ...plain, kind: 'ability', name: 'Kampfrausch', note: '', roll: '', uses: 2 };

test('Kampfrausch, Hinterhältiger Angriff und Niederstrecken', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Klassenmerkmale', samples: false },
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
    const items = owner ? [RAPIER, { ...RAGE, usesMax: 2 }] : [];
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
    class: 'Barbar 1 / Schurke 3 / Paladin 2',
    slotMax1: 2,
    slotMax2: 1,
  });
  const orc = await fighter('Ork', 4, null, { dmgResist: 'Stich' });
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
  const rage = player.getByTestId('feature-rage');
  await fits(rage);
  await fits(player.getByTestId('feature-layOnHands'));
  await shot(player, 'kampf');
  await rage.click();
  await expect(player.getByTestId('feature-rageEnd')).toContainText('noch 10 Rd.');

  // Vorteil erfüllt die Bedingung; würfeln, bis es trifft.
  let hit: { attack: { damage: { expression: string } | null; crit: boolean } } | null = null;
  while (!hit?.attack.damage || hit.attack.crit)
    hit = (
      await act(
        {
          type: 'dice.roll',
          expression: '2d20kh1+10',
          label: 'Rapier',
          as: kai.characterId,
          cost: 'reaction',
          attack: { targetIds: [orc.tokenId], damage: '1d8+3', damageType: 'piercing' },
        },
        (m) => m.type === 'message' && !!(m.item as { attack?: unknown }).attack,
      )
    ).item as typeof hit;
  expect(hit!.attack.damage!.expression).toBe('1d8+3+2');

  await player.getByRole('tab', { name: 'Protokoll' }).click();
  const sneak = player.getByTestId('strike-sneak').last();
  await expect(sneak).toContainText('+2W6');
  await fits(sneak);
  await fits(player.getByTestId('strike-slot').last());
  await shot(player, 'treffer');
  await sneak.click();
  await expect(player.getByTestId('extra-sneak')).toBeVisible();
  await expect(player.getByTestId('strike-sneak')).toHaveCount(0);
  await player.getByTestId('strike-slot').last().selectOption('2');
  await player.getByTestId('strike-smite').last().click();
  await expect(player.getByTestId('extra-smite')).toContainText('3W8 (gleißend)');
  await shot(player, 'verstaerkt');

  // Stich halbiert, gleißend voll.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const entry = gm.getByTestId('attack-log').last();
  const num = async (l: Locator) => Number(await l.innerText());
  const base = await num(entry.getByTestId('attack-damage'));
  const extra = (f: string) => num(entry.getByTestId(`extra-${f}`).locator('.roll-total'));
  const [stab, holy] = [base + (await extra('sneak')), await extra('smite')];
  const apply = entry.getByTestId('hp-damage');
  await expect(apply).toHaveText(`−${stab + holy}`);
  await shot(gm, 'leitung');
  await apply.click();
  const left = 90 - Math.floor(stab / 2) - holy;
  await expect
    .poll(() =>
      gm.evaluate(
        (id) =>
          (
            window as unknown as {
              __vtt: { getState(): { tokens: Record<string, { hp: number }> } };
            }
          ).__vtt.getState().tokens[id]!.hp,
        orc.tokenId,
      ),
    )
    .toBe(left);

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
