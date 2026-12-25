import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Die SL schaltet am Handy um, der
 * Treffer auf den Ork zieht sofort ab, der auf Ada wartet, bis Alex auf die Reaktion verzichtet.
 */

type View = { tokens: Record<string, { name: string; hp: number | null }> };
const hpOf = (page: Page, id: string) =>
  page.evaluate(
    (x) =>
      (window as unknown as { __vtt: { getState(): View } }).__vtt.getState().tokens[x]?.hp ?? null,
    id,
  );

test('Schaden von selbst buchen: Schalter der SL, Warten auf Reaktion, Verzicht', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Buchen', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const upsert = (kind: string) => (m: Msg) => m.type === 'upsert' && m.kind === kind;
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    const s = await act({ type: 'scene.create', name: 'Gang' }, upsert('scene'));
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, upsert('adventure'));
  }
  const makeToken = async (name: string, ownerPlayerId: string | null) => {
    const base = { assetId: null, color: '#aa3333', y: 200, size: 1, hidden: false };
    const m = await act(
      { type: 'token.create', sceneId, name, x: ownerPlayerId ? 150 : 350, ownerPlayerId, ...base },
      upsert('token'),
    );
    const { id } = m.item as { id: string };
    await act({ type: 'token.update', id, hp: 15, hpMax: 15 }, upsert('token'));
    return id;
  };
  const sheet = async (
    name: string,
    tokenId: string,
    ownerPlayerId: string | null,
    values: object,
  ) => {
    const made = await act(
      { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId },
      upsert('character'),
    );
    const { id } = made.item as { id: string };
    const own = { hp: 30, hpMax: 30, ac: 10, ...values };
    await act({ type: 'character.update', id, values: own }, upsert('character'));
    await act(
      { type: 'token.update', id: tokenId, characterId: id },
      (m) => upsert('token')(m) && (m.item as { characterId: string | null }).characterId === id,
    );
    return { name, tokenId, characterId: id, hidden: false };
  };
  const ada = await makeToken('Ada', playerId);
  const orc = await makeToken('Ork', null);
  const rogue = await sheet('Ada', ada, playerId, { class: 'Schurke 5' });
  const foe = await sheet('Ork', orc, null, {});
  const active = (m: Msg) => m.type === 'combat';
  const entries = [
    { ...foe, initiative: 20 },
    { ...rogue, initiative: 10 },
  ];
  await act({ type: 'combat.add', entries }, active);
  await act({ type: 'combat.start' }, active);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await expect.poll(() => hpOf(gm, orc)).toBe(30);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect.poll(() => hpOf(player, ada)).toBe(30);

  const tab = async (name: string) => {
    const it = gm.getByRole('tab', { name });
    await it.scrollIntoViewIfNeeded();
    await it.click();
  };
  await tab('Spieler');
  const pick = gm.getByTestId('auto-hp');
  await expect(pick).toHaveValue('off');
  await pick.selectOption('all');
  await expect(pick).toHaveValue('all');
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-schalter.png` });

  // Fester Schaden (1W2+4 = 5 oder 6), trifft außer bei einer 1 immer.
  const swing = async (as: string, target: string) => {
    for (let i = 0; i < 20; i++) {
      const m = await act(
        {
          type: 'dice.roll',
          expression: 'd20+30',
          as,
          cost: 'reaction',
          attack: { targetIds: [target], damage: '1d2+4', damageType: 'slashing' },
        },
        (x) => x.type === 'message' && !!(x.item as { attack?: unknown }).attack,
      );
      const { damage } = (m.item as { attack: { damage: { total: number } | null } }).attack;
      if (damage) return damage.total;
    }
    throw new Error('kein Treffer');
  };

  const first = await swing(rogue.characterId, orc);
  await expect.poll(() => hpOf(gm, orc)).toBe(30 - first);
  await tab('Protokoll');
  const hit = gm.getByTestId('attack-log').last();
  await expect(hit.getByTestId('auto-booked')).toBeVisible();
  await expect(hit.getByTestId('hp-damage')).toHaveCount(0);

  const second = await swing(foe.characterId, ada);
  await expect(gm.getByTestId('auto-hp-wait')).toBeVisible();
  expect(await hpOf(gm, ada)).toBe(30);
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-wartet.png` });
  const pass = player.getByTestId('reaction-pass');
  await expect(pass).toHaveText('Keine Reaktion (Ada)');
  if (process.env.SHOT) await player.screenshot({ path: `${process.env.SHOT}-spieler.png` });
  await pass.click();
  await expect.poll(() => hpOf(player, ada)).toBe(30 - second);
  await expect(pass).toHaveCount(0);

  // Zurückgenommen bleibt zurück, die Knöpfe sind wieder da.
  await gm.getByTestId('hp-undo').last().click();
  await expect.poll(() => hpOf(gm, ada)).toBe(30);
  await expect(gm.getByTestId('attack-log').last().getByTestId('hp-damage')).toBeVisible();

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
