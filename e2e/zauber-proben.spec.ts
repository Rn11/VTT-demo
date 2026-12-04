import { expect, test } from './test';
import { gmSocket } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL fordert per Knopf eine
 * Wahrnehmungsprobe SG 10 von Ada an; Spieler würfelt im Protokoll, beide sehen das Ergebnis.
 */

test('Probe anfordern: SL fordert an, Spieler würfelt im Protokoll', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Proben', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const ada = (
    await act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: playerId },
      (m) => m.type === 'upsert' && (m.item as { name: string }).name === 'Ada',
    )
  ).item as { id: string };
  await act(
    { type: 'character.update', id: ada.id, values: { wis: 14 } },
    (m) => m.type === 'upsert' && (m.item as { id: string }).id === ada.id,
  );
  ws.close();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await player.getByRole('tab', { name: 'Protokoll' }).click();

  await gm.getByTestId('check-open').click();
  await gm.getByTestId('check-field').selectOption('perception');
  await gm.getByTestId('check-dc').fill('10');
  await gm.getByTestId('check-send').click();

  const card = player.getByTestId('check-log');
  await expect(card).toContainText('Wahrnehmung');
  await expect(card).toContainText('SG 10');
  await card.getByTestId('check-roll').click();
  await expect(card.getByTestId('check-outcome')).toHaveText(/Erfolg|Misserfolg/);
  await expect(gm.getByTestId('check-outcome')).toHaveText(/Erfolg|Misserfolg/);
  await card.screenshot({ path: test.info().outputPath('probe.png') });
});
