import { expect, test } from './test';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL stellt die Spielzeit vor,
 * blendet sie ein; Spieler sieht sie erst dann, samt Protokolleintrag.
 */

test('Spielzeit: SL stellt vor und blendet für Spieler ein', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Spielzeit', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Protokoll' }).click();

  const gmTime = gm.getByTestId('game-time');
  await expect(gmTime).toContainText('Tag 1 · 08:00');
  await expect(player.getByTestId('game-time')).toHaveCount(0);
  await gmTime.getByRole('button', { name: /Tag 1 · 08:00/ }).click();

  await gmTime.getByRole('button', { name: '+8 Std.' }).click();
  await expect(gmTime).toContainText('Tag 1 · 16:00');
  await gmTime.getByRole('button', { name: 'Spielzeit für Spieler sichtbar' }).click();

  const pTime = player.getByTestId('game-time');
  await expect(pTime).toContainText('Tag 1 · 16:00');
  await expect(pTime.getByRole('button')).toHaveCount(0);

  await gmTime.getByRole('button', { name: '+1 Tag' }).click();
  await expect(pTime).toContainText('Tag 2 · 16:00');
  await expect(player.locator('.log')).toContainText('Es vergehen 1 Tag(e) – jetzt Tag 2, 16:00.');

  await gmTime.getByRole('button', { name: 'Spielzeit stellen' }).click();
  await gmTime.getByLabel('Uhrzeit').fill('22:30');
  await gmTime.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(pTime).toContainText('Tag 2 · 22:30');
  await gmTime.screenshot({ path: test.info().outputPath('spielzeit.png') });
});
