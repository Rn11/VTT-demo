import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Spieler steigt mit Magierin 4 → 5
 * auf und wählt zwei neue Zauber bis Grad 3; sie landen im Bogen, Protokoll nennt sie.
 */

test('Stufenaufstieg: neue Zauber wählen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Zauberbuch', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const mia = (
    await act(
      { type: 'character.create', name: 'Mia', templateId: 'dnd5e', ownerPlayerId: playerId },
      (m) => m.type === 'upsert' && (m.item as { name: string }).name === 'Mia',
    )
  ).item as { id: string };
  await act(
    { type: 'character.update', id: mia.id, values: { class: 'Magierin 4', int: 16, hpMax: 20 } },
    (m) => m.type === 'upsert' && (m.item as { id: string }).id === mia.id,
  );
  ws.close();

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Mia' }).click();
  const sheet = player.getByRole('dialog', { name: 'Mia' });
  await sheet.getByRole('button', { name: /Stufenaufstieg/ }).click();
  const up = sheet.getByTestId('levelup');
  await up.getByRole('radio', { name: 'Durchschnitt' }).check();
  const spells = up.getByTestId('levelup-new-spells');
  await expect(spells).toContainText('Neue Zauber (0/2, bis Grad 3)');
  await expect(spells.getByRole('checkbox', { name: /Kegel der Kälte/ })).toHaveCount(0);
  await spells.getByRole('checkbox', { name: /Feuerball/ }).check();
  // Suchfeld: Treffer nach Name, Gewähltes bleibt stehen.
  const filter = spells.getByRole('searchbox');
  await filter.fill('nebelschr');
  await expect(spells.getByRole('checkbox')).toHaveCount(2);
  await spells.getByRole('checkbox', { name: /Nebelschritt/ }).check();
  await filter.fill('');
  await expect(spells.getByRole('checkbox', { name: /Hast/ })).toBeDisabled();
  await expect(up).toContainText('Vorbereitbar nach langer Rast: 8 Zauber');
  const preview = up.getByTestId('levelup-preview');
  await expect(preview).toContainText('Feuerball');
  await up.screenshot({ path: test.info().outputPath('zauber-aufstieg.png') });
  await up.getByRole('button', { name: 'Aufsteigen' }).click();
  await expect(sheet.getByLabel('Klasse & Stufe')).toHaveValue('Magierin 5');
  await sheet.getByRole('button', { name: 'Schließen' }).click();
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.locator('.log')).toContainText('Neue Zauber: Feuerball, Nebelschritt.');
  await gmCtx.close();
  await pCtx.close();
});
