import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Fünf Goblins greifen mit einem Klick
 * an, zwei stehen zu weit weg; das Protokoll fasst zusammen. Danach setzt die SL ein Monster mit
 * gewürfelten TP.
 */

type Id = { id: string };
type Store = {
  getState(): {
    me: { playerId: string };
    selectTokens(ids: string[]): void;
    characters: Record<string, { name: string; values: Record<string, unknown> }>;
  };
};
type Win = { __vtt: Store };

test('Rudel greift gemeinsam an, TP aus Trefferwürfeln', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const { adventure: adv } = (await (
    await gmCtx.request.post('/api/adventures', { data: { name: 'Rudel', samples: false } })
  ).json()) as { adventure: { id: string; inviteToken: string } };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const upsert = (kind: string) => (m: { type: string; kind?: string }) =>
    m.type === 'upsert' && m.kind === kind;
  const scene = (await act({ type: 'scene.create', name: 'Lager' }, upsert('scene'))).item as Id & {
    gridSize: number;
  };
  await act({ type: 'fog.update', sceneId: scene.id, enabled: false }, upsert('scene'));
  await player.waitForFunction(() => !!(window as unknown as Win).__vtt?.getState().me);
  const playerId = await player.evaluate(
    () => (window as unknown as Win).__vtt.getState().me.playerId,
  );
  const g = scene.gridSize;

  /** Bogen und Figur; Säbel trifft RK 5 fast immer. */
  const fighter = async (name: string, owner: string | null, col: number, row: number) => {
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
        values: { hp: 90, hpMax: 90, ac: 5, speed: 9 },
        quickRolls: [
          { label: 'Säbel', expression: 'd20+14', range: { melee: 1.5 } },
          { label: 'Säbel ⚔', expression: '1d6+2' },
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
          x: (col + 0.5) * g,
          y: (row + 0.5) * g,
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
  const ada = await fighter('Ada', playerId, 5, 5);
  const pack = [];
  for (const [i, [col, row]] of (
    [
      [4, 5],
      [6, 5],
      [5, 4],
      [12, 5],
      [12, 6],
    ] as const
  ).entries())
    pack.push(await fighter(i ? `Goblin ${i + 1}` : 'Goblin', null, col, row));
  const isCombat = (m: { type: string }) => m.type === 'combat';
  await act({ type: 'combat.settings', groupNpcs: true }, isCombat);
  await act(
    {
      type: 'combat.add',
      entries: [...pack.map((x) => ({ ...x, initiative: 15 })), { ...ada, initiative: 5 }],
    },
    isCombat,
  );
  await act({ type: 'combat.start' }, isCombat);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const all = gm.getByTestId('mob-attack').getByRole('button', { name: 'Alle 5: Säbel' });
  await expect(all).toBeDisabled();
  await gm.evaluate(
    (id) => (window as unknown as Win).__vtt.getState().selectTokens([id]),
    ada.tokenId,
  );
  await all.click();

  const entry = gm.getByTestId('log-mob');
  await expect(entry.getByTestId('mob-line')).toContainText(/3 × Goblin gegen Ada/);
  await expect(entry.getByTestId('mob-skipped')).toContainText('außer Reichweite: 2');
  await gm.screenshot({ path: 'test-results/rudel-sl.png' });
  await entry.getByRole('button', { name: 'Einzelne Angriffe (3)' }).click();
  await expect(entry.locator('.mob-entries > li')).toHaveCount(3);

  // Die Spieler sehen die Zusammenfassung, aber nicht, wer zurückblieb.
  const seen = player.getByTestId('log-mob');
  await expect(seen.getByTestId('mob-line')).toContainText(/3 × Goblin gegen Ada/);
  await expect(seen.getByTestId('mob-skipped')).toHaveCount(0);
  await expect(seen.getByTestId('mob-apply')).toHaveCount(0);

  // Bei drei Einsen in Folge gäbe es nichts anzuwenden (1 zu 8000).
  await entry.getByTestId('mob-apply').click();
  await expect(entry.getByTestId('mob-applied')).toContainText('Ada');
  await expect(entry.getByTestId('mob-apply')).toHaveCount(0);
  await gm.screenshot({ path: 'test-results/rudel-offen.png' });
  await player.setViewportSize({ width: 390, height: 844 });
  await player.screenshot({ path: 'test-results/rudel-handy.png' });

  // Zweiter Klick: Die Aktionen sind verbraucht.
  await all.click();
  await expect(gm.getByText('Aktion verbraucht: 3').or(gm.locator('.toast')).first()).toBeVisible();

  // TP würfeln: Ein Oger hat 7W10+21, also 28 bis 91.
  await gm.getByRole('tab', { name: 'Kompendium' }).click();
  await gm.getByLabel(/^Suchen/).fill('Oger');
  await gm
    .getByTestId('comp-entry')
    .filter({ hasText: /^\W*Oger/ })
    .first()
    .getByRole('button')
    .first()
    .click();
  await gm.getByTestId('roll-hp-toggle').check();
  await gm.screenshot({ path: 'test-results/rudel-tp.png' });
  await gm.getByRole('button', { name: 'Auf Karte setzen' }).click();
  const hp = () =>
    gm.evaluate(() => {
      const list = Object.values((window as unknown as Win).__vtt.getState().characters);
      return list.find((c) => c.name.startsWith('Oger'))?.values;
    });
  await expect.poll(async () => typeof (await hp())?.hp).toBe('number');
  const values = (await hp())!;
  expect(values.hp).toBe(values.hpMax);
  expect(values.hp as number).toBeGreaterThanOrEqual(28);
  expect(values.hp as number).toBeLessThanOrEqual(91);

  ws.close();
  await Promise.all([gmCtx.close(), pCtx.close()]);
});
