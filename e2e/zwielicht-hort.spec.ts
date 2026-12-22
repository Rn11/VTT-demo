import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL erlaubt das Verzögern und nimmt
 * den Hort auf; der Spieler schiebt seinen Zug, der Hort handelt bei 20, Verstärkung trifft in
 * Runde 2 ein. Danach dieselben Bedienelemente bei 390 px.
 */

test('Zug verzögern, Hortaktion und Verstärkung', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Vulkanhort', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const isCombat = (m: Msg) => m.type === 'combat';
  const upsert = (kind: string) => (m: Msg) => m.type === 'upsert' && m.kind === kind;
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    sceneId = (
      (await act({ type: 'scene.create', name: 'Hort' }, upsert('scene'))).item as { id: string }
    ).id;
    await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  }
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const token = async (name: string, x: number, ownerPlayerId: string | null) =>
    (
      (
        await act(
          {
            type: 'token.create',
            sceneId,
            name,
            assetId: null,
            color: '#3366aa',
            x,
            y: 300,
            size: 1,
            hidden: false,
            ownerPlayerId,
          },
          upsert('token'),
        )
      ).item as { id: string }
    ).id;
  const sheet = (
    await act(
      { type: 'character.create', name: 'Drache', templateId: 'dnd5e', ownerPlayerId: null },
      upsert('character'),
    )
  ).item as { id: string };
  await act(
    {
      type: 'character.update',
      id: sheet.id,
      values: { features: 'Hortaktionen: Lavafontäne; Beben; Giftwolke.' },
    },
    upsert('character'),
  );
  await act(
    {
      type: 'combat.add',
      entries: [
        {
          name: 'Ada',
          tokenId: await token('Ada', 300, playerId),
          characterId: null,
          hidden: false,
          initiative: 25,
        },
        {
          name: 'Drache',
          tokenId: await token('Drache', 500, null),
          characterId: sheet.id,
          hidden: false,
          initiative: 22,
        },
      ],
    },
    isCombat,
  );
  await act(
    {
      type: 'encounter.create',
      sceneId,
      name: 'Kultisten',
      groups: [
        {
          entryId: 'srd-m-goblin',
          count: 2,
          x: 400,
          y: 500,
          formation: 'line',
          hidden: false,
          assetId: null,
        },
      ],
    },
    upsert('encounter'),
  );
  ws.close();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect(player.getByTestId('map').locator('canvas')).toBeVisible();

  await gm.getByRole('tab', { name: 'Kampf' }).click();
  await gm.getByText('Gruppen, Timer, Hort, Überraschung').click();
  await gm.getByLabel('Zug verzögern erlauben (Hausregel)').click();
  await gm.getByLabel('Hortaktion bei Initiative 20').click();
  await expect(gm.getByLabel('Hortaktion bei Initiative 20')).toBeChecked();
  const card = gm.getByTestId('encounter');
  await card.getByLabel('ab Runde').fill('2');
  await card.getByLabel('ab Runde').press('Tab');
  await card.getByRole('button', { name: 'Starten' }).click();
  const waves = gm.getByTestId('reinforce');
  await expect(waves).toContainText('Runde 2');
  await expect(waves).toContainText('Goblin ×2');

  // Spieler am Handy: Zug hinter den Drachen schieben, danach geht er weiter.
  const bar = player.locator('.initiative-bar');
  await expect(bar.locator('li.current')).toContainText('Ada');
  await player.screenshot({ path: test.info().outputPath('verzoegern-handy.png') });
  await bar.getByRole('button', { name: /Verzögern/ }).click();
  await expect(bar.locator('li.current')).toContainText('Drache');
  const gmBar = gm.locator('.initiative-bar');
  const next = gmBar.getByRole('button', { name: /Nächster Zug/ });
  await next.click();
  await expect(bar.locator('li.current')).toContainText('Ada');
  await bar.getByRole('button', { name: /Zug beenden/ }).click();

  // Hort: verdeckt für Spieler, eine Aktion je Runde.
  await expect(gmBar.locator('li.current')).toContainText('Hort');
  await expect(bar.locator('li.current')).toContainText('Verdeckter Zug');
  const lair = gm.getByTestId('lair');
  // Offene Makroleiste und Werkzeuge verdecken die Hortaktionen nicht.
  const macros = gm.getByTestId('macro-bar');
  await macros.getByRole('button', { name: 'Makroleiste', exact: true }).click();
  await expect(macros.locator('.macro-slots')).toBeVisible();
  const lairBox = (await gm.getByTestId('legendary').boundingBox())!;
  const railBox = (await gm.locator('.map-rail').boundingBox())!;
  expect(lairBox.y + lairBox.height).toBeLessThanOrEqual((await macros.boundingBox())!.y);
  expect(lairBox.x).toBeGreaterThanOrEqual(railBox.x + railBox.width);
  await lair.getByRole('button', { name: /Beben/ }).click();
  await expect(lair.getByRole('button', { name: /Lavafontäne/ })).toBeDisabled();
  await gm.screenshot({ path: test.info().outputPath('hort.png') });

  // Runde 2: Verstärkung steht auf der Karte und in der Reihenfolge.
  await next.click();
  await expect(bar).toContainText('Runde 2');
  await expect(bar).toContainText('Goblin');
  await expect(waves).toHaveCount(0);
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.locator('.log')).toContainText('Verstärkung trifft ein: Goblin ×2');
  await expect(gm.locator('.log')).toContainText('Hort: Hortaktion – Beben');
  await expect(player.getByText(/Hortaktion/)).toHaveCount(0);

  // Dieselben Bedienelemente am Handy der SL: nichts ragt seitlich hinaus.
  await gm.setViewportSize({ width: 390, height: 844 });
  await gm.getByRole('tab', { name: 'Kampf' }).click();
  await card.getByRole('button', { name: 'Starten' }).click();
  await expect(waves).toBeVisible();
  for (const [name, el] of [
    ['einstellungen', gm.locator('.combat-settings')],
    ['verstaerkung', waves],
    ['begegnung', card],
  ] as const) {
    await el.scrollIntoViewIfNeeded();
    const box = (await el.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await el.evaluate((n) => n.scrollWidth <= n.clientWidth + 1)).toBe(true);
    await gm.screenshot({ path: test.info().outputPath(`handy-${name}.png`) });
  }
  await gmCtx.close();
  await pCtx.close();
});
