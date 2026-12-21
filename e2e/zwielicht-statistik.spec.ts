import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/* Läuft nach table.spec (Dateiname), das das Konto einrichtet. Statistik und Rückblick (#100). */

test('Würfelstatistik und Sitzungsrückblick', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Statistik', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  for (const hidden of [false, true])
    await act({ type: 'dice.roll', expression: 'd20', hidden }, (m) => m.type === 'message');

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('button', { name: 'Statistik' }).click();
  const row = player.getByTestId('stats-row');
  await expect(row).toHaveCount(1);
  await expect(row.getByRole('cell').first()).toHaveText('1');
  await player.getByRole('button', { name: 'Gesamt' }).click();
  await expect(row).toContainText('Spielleitung');
  await player.screenshot({ path: test.info().outputPath('statistik.png') });
  await player.keyboard.press('Escape');

  await player.getByRole('tab', { name: 'Tagebuch' }).click();
  await player.getByRole('button', { name: 'Sitzung zusammenfassen' }).click();
  const entry = player.getByTestId('journal-entry');
  await expect(entry.getByRole('textbox').first()).toHaveValue(/^Sitzung vom /);
  await expect(entry.getByRole('textbox').last()).toHaveValue(/Spielleitung: 1 Würfe; W20 Schnitt/);

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
