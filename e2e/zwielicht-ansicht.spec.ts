import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Spieleransicht (#104): Die SL sieht
 * den Tisch durch die Augen eines Spielers, kann dort nichts ändern und kehrt per Klick zurück.
 */

test('Spieleransicht der Spielleitung', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Ansicht', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  await act(
    { type: 'scene.create', name: 'Halle' },
    (m) => m.type === 'upsert' && m.kind === 'adventure',
  );
  const pCtx = await browser.newContext();
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  await act(
    { type: 'dice.roll', expression: '1W4', hidden: true, label: 'Hinterhalt' },
    (m) => m.type === 'message',
  );
  await act({ type: 'chat.send', text: 'Willkommen' }, (m) => m.type === 'message');

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await expect(gm.locator('.log')).toContainText('Hinterhalt');
  await gm.getByRole('tab', { name: 'Spieler' }).click();
  await gm.getByRole('button', { name: 'Ansicht: Alex' }).click();

  const bar = gm.getByTestId('preview-bar');
  await expect(bar).toContainText('Ansicht von Alex');
  await expect(gm.locator('.log')).toContainText('Willkommen');
  await expect(gm.locator('.log')).not.toContainText('Hinterhalt');
  await expect(gm.getByRole('tab', { name: 'Notizen' })).toHaveCount(0);
  await expect(gm.locator('#chat-input')).toHaveCount(0);
  await expect(gm.getByRole('toolbar')).toHaveCount(0);

  // Änderungen am Tisch kommen live an.
  await act({ type: 'chat.send', text: 'Es klopft' }, (m) => m.type === 'message');
  await expect(gm.locator('.log')).toContainText('Es klopft');
  if (process.env.SHOT) await gm.screenshot({ path: process.env.SHOT });

  await gm.getByRole('button', { name: 'Ansicht beenden' }).click();
  await expect(bar).toHaveCount(0);
  // Zurück im selben Reiter, mit allen SL-Einträgen.
  await expect(gm.getByRole('tab', { name: 'Spieler' })).toHaveAttribute('aria-selected', 'true');
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.locator('.log')).toContainText('Hinterhalt');
  await expect(gm.locator('#chat-input')).toBeVisible();
  ws.close();
});
