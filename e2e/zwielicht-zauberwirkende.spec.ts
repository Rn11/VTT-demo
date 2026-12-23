import { expect, test, type Locator, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Merkmale der Zauberwirkenden (#195):
 * Untote vertreiben, Ki, Metamagie und Zauberpunkte am Handy, Arkane Erholung im Bogen.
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

const plain = { qty: 1, note: '', roll: '', uses: null, usesMax: null };
const pool = (name: string, uses: number) => ({
  ...plain,
  kind: 'ability',
  name,
  uses,
  usesMax: uses,
});
const HANDS = {
  ...plain,
  kind: 'ability',
  name: 'Brennende Hände',
  note: 'Aktion, 4,5 m Kegel',
  roll: '3d6',
  level: 1,
  damageType: 'fire',
  save: { ability: 'dex', half: true },
};

test('Vertreiben, Ki, Metamagie und Zauberpunkte', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Zauberwirkende', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: PHONE });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const alex = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const scene = (await act({ type: 'scene.create', name: 'Gruft' }, (m) => m.type === 'upsert'))
    .item as { id: string; gridSize: number };
  await act({ type: 'fog.update', sceneId: scene.id, enabled: false }, (m) => m.type === 'upsert');
  const fighter = async (
    name: string,
    x: number,
    owner: string | null,
    values: object,
    items: object[] = [],
  ) => {
    const { id } = (
      await act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        isSheet,
      )
    ).item as { id: string };
    const all = { hp: 90, hpMax: 90, ac: 10, str: 10, dex: 16, wis: 16, cha: 16, prof: 4 };
    await act({ type: 'character.update', id, values: { ...all, ...values }, items }, isSheet);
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
  const sora = await fighter(
    'Sora',
    3,
    alex,
    {
      class: 'Zauberer 5 / Mönch 5 / Kleriker 5 / Magier 2',
      spellDc: 40,
      slotMax1: 4,
      slotMax2: 2,
      slot2: 1,
      metamagic1: 'quickened',
    },
    [pool('Zauberpunkte', 5), pool('Ki', 5), pool('Göttliche Macht fokussieren', 1), HANDS],
  );
  const ghoul = await fighter('Ghul', 4, null, { species: 'Untoter', class: 'HG 1' });
  await act(
    {
      type: 'combat.add',
      entries: [sora, ghoul].map((x, i) => ({ ...x, hidden: false, initiative: 20 - i })),
    },
    (m) => m.type === 'combat',
  );
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');

  // Zweite Metamagie im Bogen wählen; Arkane Erholung erst nach dem Kampf.
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Kampf' }).click();
  const turn = player.getByTestId('turn-rolls');
  for (const id of ['caster-turnUndead', 'caster-flurry', 'caster-stepDisengage', 'meta-quickened'])
    await fits(turn.getByTestId(id));
  await fits(turn.getByTestId('caster-convert'));
  await shot(player, 'kampf');

  await turn.getByTestId('caster-turnUndead').click();
  await expect(turn.getByTestId('caster-turnUndead')).toBeDisabled();
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  const turning = player.getByTestId('save-log').last();
  await expect(turning).toContainText('vertrieben');
  await expect(turning.getByTestId('save-destroy')).toContainText('1/2');
  await turning.scrollIntoViewIfNeeded();
  await shot(player, 'vertreiben');

  // Beschleunigt: Der Zauber kostet die Bonusaktion und 2 Punkte, danach ist die Wahl weg.
  await player.evaluate(
    (id) =>
      (window as unknown as { __vtt: { setState(s: object): void } }).__vtt.setState({
        selectedTokenIds: [id],
      }),
    ghoul.tokenId,
  );
  await player.getByRole('tab', { name: 'Kampf' }).click();
  const quick = turn.getByTestId('meta-quickened');
  await quick.click();
  await expect(quick).toHaveAttribute('aria-pressed', 'true');
  await turn.getByTestId('quick-spell').click();
  await expect(turn.getByTestId('caster-points')).toHaveText('Zauberpunkte 3/5');
  await expect(quick).toHaveAttribute('aria-pressed', 'false');
  await shot(player, 'metamagie');

  // Nach dem Kampf im Bogen: Punkte in einen Platz, Arkane Erholung für den nächsten.
  await act({ type: 'combat.end' }, (m) => m.type === 'combat');
  await act(
    { type: 'character.update', id: sora.characterId, values: { slot1: 3, slot2: 1 } },
    isSheet,
  );
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Sora' }).click();
  const dialog = player.getByRole('dialog', { name: 'Sora' });
  const sheet = dialog.getByTestId('sheet-class-features');
  await sheet.getByTestId('metamagic-2').selectOption('empowered');
  await sheet.getByTestId('caster-convert-pick').selectOption('pointsToSlot:2');
  await sheet.getByTestId('caster-convert').click();
  await expect(sheet.getByTestId('caster-points')).toHaveText('Zauberpunkte 0/5');
  const slot = sheet.getByTestId('recover-1-0');
  await fits(slot);
  await slot.click();
  await expect(slot).toHaveAttribute('aria-pressed', 'true');
  await shot(player, 'bogen');
  await sheet.getByTestId('caster-recover').click();
  await expect(sheet.getByTestId('caster-recovery')).toHaveCount(0);

  await player.keyboard.press('Escape');

  // Verstärkter Zauber: Knopf am Schaden, nur solange Punkte da sind.
  const refill = [pool('Zauberpunkte', 5), HANDS];
  await act({ type: 'character.update', id: sora.characterId, items: refill }, isSheet);
  await act(
    {
      type: 'spell.cast',
      label: HANDS.name,
      as: sora.characterId,
      targetIds: [ghoul.tokenId],
      ability: 'dex',
      dc: 15,
      half: true,
      damage: '12d6',
    },
    (m) => m.type === 'message' && !!(m.item as { save?: unknown }).save,
  );
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  const empower = player.getByTestId('boost-empower').last();
  await fits(empower);
  await shot(player, 'verstaerkt');
  await empower.click();
  await expect(player.getByText(/Verstärkter Zauber, \d Würfel neu/)).toBeVisible();

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
