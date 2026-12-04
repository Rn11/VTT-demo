import { expect, test } from './test';
import { gmSocket } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL fordert per Knopf eine
 * Stabilitätswurf (Call of Cthulhu, Verlust 2/2) von Ivy an; Spieler würfelt, STA sinkt auf 48.
 */

test('Stabilitätswurf: Verlust landet im Protokoll und auf dem Bogen', async ({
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
    await (
      await api.post('/api/adventures', { data: { name: 'Stabilität', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const ivy = (
    await act(
      { type: 'character.create', name: 'Ivy', templateId: 'coc7', ownerPlayerId: playerId },
      (m) => m.type === 'upsert' && (m.item as { name: string }).name === 'Ivy',
    )
  ).item as { id: string };
  await act(
    { type: 'character.update', id: ivy.id, values: { san: 50 } },
    (m) => m.type === 'upsert' && (m.item as { id: string }).id === ivy.id,
  );
  ws.close();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await player.getByRole('tab', { name: 'Protokoll' }).click();

  await gm.getByTestId('check-open').click();
  await gm.getByTestId('check-field').selectOption('san');
  await gm.getByTestId('sanity-success').fill('2');
  await gm.getByTestId('sanity-fail').fill('2');
  await gm.getByTestId('check-send').click();

  const card = player.getByTestId('check-log');
  await expect(card).toContainText('Stabilität');
  await expect(card).toContainText('Verlust 2/2');
  await card.getByTestId('check-roll').click();
  await expect(card.getByTestId('sanity-result')).toContainText('−2 STA → 48');
  await expect(gm.getByTestId('sanity-result')).toContainText('−2 STA → 48');
  await card.screenshot({ path: test.info().outputPath('stabilitaet.png') });
});
