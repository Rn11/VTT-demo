import { expect, test } from '@playwright/test';
import { gmSocket } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname). Zufallstabelle: Würfeln zeigt der SL nur einen Vorschlag,
 * erst „Übernehmen“ legt eine Ereigniskarte ins Protokoll (ohne „würfelt“, ohne Würfel).
 */

test('Tabellenwurf: Vorschlag nur für die SL, Übernahme als Ereigniskarte', async ({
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
    await (await api.post('/api/adventures', { data: { name: 'Ereignis', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  expect(
    (await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } })).ok(),
  ).toBe(true);

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  await act(
    { type: 'table.create', name: 'Geräusche', rows: ['Schritte hinter euch'] },
    (m) => m.type === 'upsert' && m.kind === 'rollTable',
  );
  ws.close();

  const gm = await gmCtx.newPage();
  const player = await pCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await player.goto(`/a/${adv.id}`);
  await expect(player.getByTestId('map').locator('canvas')).toBeVisible();

  await gm.getByRole('tab', { name: 'Tabellen' }).click();
  await gm.getByRole('button', { name: 'Verdeckt würfeln' }).click();
  const proposal = gm.getByTestId('table-result');
  await expect(proposal).toContainText('Schritte hinter euch');
  await expect(proposal.getByRole('checkbox')).toBeChecked();
  await proposal.getByRole('checkbox').uncheck();

  // Noch nichts im Protokoll – bei niemandem.
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.getByTestId('log-event')).toHaveCount(0);
  await expect(player.getByText('Schritte hinter euch')).toHaveCount(0);

  await gm.getByRole('tab', { name: 'Tabellen' }).click();
  await gm.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(gm.getByTestId('table-result')).toHaveCount(0);

  const card = player.getByTestId('log-event');
  await expect(card).toContainText('Geräusche');
  await expect(card).toContainText('Schritte hinter euch');
  await expect(card).not.toContainText('Spielleitung');
  await expect(card).not.toContainText('würfelt');

  await gmCtx.close();
  await pCtx.close();
});
