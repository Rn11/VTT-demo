import { expect, test } from './test';
import { gmSocket } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Gruppenübersicht (#91): Spieler
 * sieht die Gruppe, legt einen Gegenstand ins Gruppeninventar; die SL zahlt in die Kasse ein.
 */

test('Gruppenübersicht: Karten, Gruppenkasse und Gruppeninventar', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Gruppe', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const alexId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const made = await act(
    { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  const adaId = (made.item as { id: string }).id;
  await act(
    { type: 'character.update', id: adaId, values: { hp: 7, hpMax: 12, ac: 15 } },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);

  await player.getByRole('tab', { name: 'Gruppe' }).click();
  const card = player.getByTestId('party-member');
  await expect(card).toContainText('Ada');
  await expect(card).toContainText('TP 7/12');
  await expect(card).toContainText('RK 15');

  // Spieler legt ein Seil ins Gruppeninventar.
  await player.getByLabel('Gegenstand').fill('Seil');
  await player.getByRole('button', { name: 'Hinzufügen' }).click();
  await gm.getByRole('tab', { name: 'Gruppe' }).click();
  await expect(gm.getByTestId('party-item')).toContainText('Seil');

  // SL zahlt 25 Münzen ohne Bogen ein; der Spieler sieht die Kasse.
  await gm.getByLabel('Anzahl', { exact: true }).first().fill('25');
  await gm.getByRole('button', { name: 'Einzahlen' }).click();
  await expect(player.getByTestId('party-coins')).toContainText('25');

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
