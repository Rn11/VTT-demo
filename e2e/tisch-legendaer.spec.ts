import { expect, test } from '@playwright/test';
import { gmSocket, type Msg } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Ausgewachsener Roter Drache im
 * Kampf: legendäre Aktion im Zug der Spielerin (Vorrat sinkt, Spieler sehen nur die Ansage),
 * im eigenen Zug frisch und gesperrt; Mehrfachangriff als ein Knopf.
 */

test('Drache: legendäre Aktionen und Mehrfachangriff', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Drachenhort', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    const s = await act(
      { type: 'scene.create', name: 'Hort' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  }
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  const isToken = (m: Msg) => m.type === 'upsert' && m.kind === 'token';
  const ada = (
    await act(
      {
        type: 'token.create',
        sceneId,
        name: 'Ada',
        assetId: null,
        color: '#3366aa',
        x: 300,
        y: 300,
        size: 1,
        hidden: false,
        ownerPlayerId: playerId,
      },
      isToken,
    )
  ).item as { id: string };
  const dragon = (
    await act(
      {
        type: 'compendium.spawn',
        entryId: 'srd-m-adult-red-dragon',
        sceneId,
        x: 500,
        y: 300,
        hidden: false,
        assetId: null,
      },
      isToken,
    )
  ).item as { id: string; characterId: string };
  await act(
    {
      type: 'combat.add',
      entries: [
        { name: 'Ada', tokenId: ada.id, characterId: null, hidden: false, initiative: 20 },
        {
          name: 'Drache',
          tokenId: dragon.id,
          characterId: dragon.characterId,
          hidden: false,
          initiative: 5,
        },
      ],
    },
    (m) => m.type === 'combat',
  );
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');
  ws.close();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect(player.getByTestId('map').locator('canvas')).toBeVisible();

  const bar = gm.getByTestId('legendary');
  await expect(bar).toContainText('◆◆◆');
  await expect(bar).toContainText('🛡 3/3');
  await bar.getByRole('button', { name: '★ Entdecken' }).click();
  await expect(bar).toContainText('◆◆◇');
  // Flügelangriff ohne Ziele: erst Explosion aufziehen, Vorrat bleibt.
  await bar.getByRole('button', { name: '★ Flügelangriff (2)' }).click();
  await expect(bar).toContainText('◆◆◇');
  await bar.getByRole('button', { name: '★ Schwanzangriff' }).click();
  await expect(bar).toContainText('◆◇◇');
  await expect(bar.getByRole('button', { name: '★ Flügelangriff (2)' })).toBeDisabled();
  await bar.screenshot({ path: test.info().outputPath('legendaer.png') });
  await expect(player.getByText('Drache: legendäre Aktion – Schwanzangriff')).toBeVisible();
  await expect(player.getByTestId('legendary')).toHaveCount(0);

  // Zug des Drachen: Vorrat frisch, aber gesperrt; Mehrfachangriff als ein Knopf.
  await gm.getByRole('tab', { name: 'Kampf' }).click();
  await gm
    .getByRole('button', { name: /Nächster Zug/ })
    .first()
    .click();
  const turn = gm.locator('.monster-turn');
  await expect(turn).toBeVisible();
  await expect(bar).toContainText('◆◆◆');
  await expect(bar.getByRole('button', { name: '★ Entdecken' })).toBeDisabled();
  await expect(turn.getByTestId('multiattack')).toContainText('Mehrfachangriff ×3');
  await turn.getByTestId('multiattack').click();
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.locator('.log').getByText('Klaue', { exact: true })).toHaveCount(2);
  await gmCtx.close();
  await pCtx.close();
});
