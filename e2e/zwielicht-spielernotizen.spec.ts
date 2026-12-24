import { expect, test } from './test';
import { loginGm } from './gm-login';

/* Läuft nach table.spec (Dateiname), das das Konto einrichtet. Eigene Notizen der Spieler (#216). */

test('Eigene Notizen: privat, dann mit der SL geteilt', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Notizbuch', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Notizen' }).click();
  await gm.getByRole('button', { name: 'Verstanden' }).click();
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Notizen' }).click();
  await player.getByRole('button', { name: 'Neue Notiz' }).click();

  const note = player.getByTestId('player-note');
  await note.getByRole('textbox', { name: 'Titel' }).fill('Verdacht');
  await note.getByRole('textbox', { name: 'Text' }).fill('Der **Graf** lügt.');
  await note.getByRole('button', { name: 'Vorschau' }).click();
  await expect(note.locator('strong')).toHaveText('Graf');
  await expect(gm.getByText('Von Spielern geteilt')).toHaveCount(0);

  // Übersteht das Neuladen.
  await player.getByRole('button', { name: 'Verstanden' }).click();
  await player.reload();
  await player.getByRole('tab', { name: 'Notizen' }).click();
  await expect(note.getByRole('textbox', { name: 'Titel' })).toHaveValue('Verdacht');
  await note.scrollIntoViewIfNeeded();
  await player.screenshot({ path: test.info().outputPath('notizen-handy.png') });

  const share = note.getByRole('checkbox', { name: 'mit der Spielleitung teilen' });
  await share.click();
  await expect(share).toBeChecked();
  const shared = gm.getByTestId('player-note');
  await expect(shared).toContainText('Alex');
  await expect(shared).toContainText('Der Graf lügt.');
  await shared.scrollIntoViewIfNeeded();
  await gm.screenshot({ path: test.info().outputPath('notizen-sl.png') });

  await share.click();
  await expect(shared).toHaveCount(0);
  await gmCtx.close();
  await pCtx.close();
});
