import type { Browser } from '@playwright/test';
import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Gegenzauber: Ork-Magier wirkt einen
 * Feuerball, die Spielerin bekommt das Angebot im Protokoll und unterbricht den Zauber. Danach
 * Reaktionen aus Merkmalen am Treffer.
 */

const item = (name: string, level: number) => ({
  kind: 'ability',
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  level,
});

type Values = Record<string, string | number>;

/** Ada (Spielerin Alex) steht im Kampf neben dem Ork-Magier; ihr Protokoll ist offen. */
async function duel(
  browser: Browser,
  baseURL: string | undefined,
  name: string,
  { values, items }: { values: Values; items: ReturnType<typeof item>[] },
) {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (await (await api.post('/api/adventures', { data: { name, samples: true } })).json())
    .adventure as { id: string; inviteToken: string };

  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const sceneId = snapshot.adventure.activeSceneId;
  const cell = snapshot.scenes.find((s) => s.id === sceneId)!.gridSize;
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  await act({ type: 'scene.update', id: sceneId, darkness: 0 }, (m) => m.type === 'upsert');
  const upsert = (kind: string, name: string) => (m: Msg) =>
    m.type === 'upsert' && m.kind === kind && (m.item as { name: string }).name === name;
  const sheet = async (name: string, owner: string | null, own: Values = {}) => {
    const c = (
      await act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        upsert('character', name),
      )
    ).item as { id: string };
    await act(
      {
        type: 'character.update',
        id: c.id,
        values: { hp: 30, hpMax: 30, ac: 12, slotMax3: 1, ...own },
        items: owner ? items : [item('Feuerball', 3)],
      },
      (m) => m.type === 'upsert' && (m.item as { id: string }).id === c.id,
    );
    return c.id;
  };
  const token = async (name: string, cx: number, characterId: string, owner: string | null) => {
    const t = (
      await act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#aa3333',
          x: (cx + 0.5) * cell,
          y: 2.5 * cell,
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        },
        upsert('token', name),
      )
    ).item as { id: string };
    await act(
      { type: 'token.update', id: t.id, characterId },
      (m) =>
        m.type === 'upsert' && (m.item as { characterId?: string }).characterId === characterId,
    );
    return t.id;
  };
  const ada = await sheet('Ada', playerId, values);
  const adaTok = await token('Ada', 2, ada, playerId);
  const ork = await sheet('Ork-Magier', null);
  const orcTok = await token('Ork-Magier', 3, ork, null);
  await act(
    {
      type: 'combat.add',
      entries: [
        { name: 'Ada', tokenId: adaTok, characterId: ada, hidden: false, initiative: 20 },
        { name: 'Ork-Magier', tokenId: orcTok, characterId: ork, hidden: false, initiative: 5 },
      ],
    },
    (m) => m.type === 'combat',
  );
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  const close = async () => {
    ws.close();
    await gmCtx.close();
    await pCtx.close();
  };
  return { player, gmCtx, advId: adv.id, act, ork, adaTok, close };
}

test('Gegenzauber: Spielerin unterbricht den Feuerball des Orks', async ({ browser, baseURL }) => {
  const { player, act, ork, adaTok, close } = await duel(browser, baseURL, 'Magierduell', {
    values: {},
    items: [item('Gegenzauber', 3)],
  });
  await act(
    {
      type: 'spell.cast',
      label: 'Feuerball',
      as: ork,
      targetIds: [adaTok],
      ability: 'dex',
      dc: 13,
      half: true,
      damage: '8d6',
      use: { item: 'Feuerball', slot: 3 },
    },
    (m) => m.type === 'message',
  );
  const entry = player.getByTestId('log-entry').filter({ hasText: 'Feuerball' }).first();
  const counter = entry.getByTestId('reaction-counterspell');
  await expect(counter).toContainText('Gegenzauber (Ada)');
  await counter.click();
  await expect(entry.getByTestId('countered-note')).toContainText(
    'Per Gegenzauber unterbrochen (Ada)',
  );
  await expect(counter).toHaveCount(0);
  await expect(player.getByTestId('log-entry').last()).toContainText(
    'Ada unterbricht „Feuerball“ per Gegenzauber.',
  );
  await close();
});

test('Unglaubliches Ausweichen halbiert, danach trifft der Höllische Tadel', async ({
  browser,
  baseURL,
}) => {
  const { player, gmCtx, advId, act, ork, adaTok, close } = await duel(
    browser,
    baseURL,
    'Schurkenreaktionen',
    {
      values: { class: 'Schurke 5', slotMax1: 1, slotMax2: 1, spellDc: 14 },
      items: [item('Höllischer Tadel', 1)],
    },
  );
  const strike = (label: string) =>
    act(
      {
        type: 'dice.roll',
        as: ork,
        label,
        expression: 'd20+50',
        cost: 'reaction',
        attack: { targetIds: [adaTok], damage: '9', damageType: 'slashing' },
      },
      (m) => m.type === 'message',
    );
  await strike('Axthieb');
  const entry = player.getByTestId('log-entry').filter({ hasText: 'Axthieb' }).first();
  await expect(entry.getByTestId('reaction-rebuke')).toContainText('Höllischer Tadel (Ada)');
  await entry.getByTestId('reaction-dodge').click();
  await expect(entry.getByTestId('attack-cut')).toContainText('halbiert');
  await expect(entry.getByTestId('attack-cut')).toContainText('→ 4');
  // Die Reaktion ist verbraucht.
  await expect(entry.getByTestId('reaction-offers')).toHaveCount(0);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${advId}`);
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  const atGm = gm.getByTestId('log-entry').filter({ hasText: 'Axthieb' }).first();
  await expect(atGm.locator('.msg-hp')).toContainText('4');

  await act({ type: 'combat.next' }, (m) => m.type === 'combat');
  await act({ type: 'combat.next' }, (m) => m.type === 'combat');
  await strike('Zweithieb');
  const second = player.getByTestId('log-entry').filter({ hasText: 'Zweithieb' }).first();
  await second.getByTestId('reaction-slot').selectOption('2');
  await second.getByTestId('reaction-rebuke').click();
  await expect(player.getByTestId('log-entry').last()).toContainText('3W10');
  await close();
});
