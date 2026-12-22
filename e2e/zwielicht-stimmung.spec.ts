import { expect, test } from './test';
import { loginGm } from './gm-login';
import { playing, silentWav, trackAudio } from './sound';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Szenen-Stimmung: Die SL gibt der
 * Gruft eigenen Ton; beim Zeigen der Szene blendet beim Spieler der alte Titel aus und der neue ein.
 */

test('Szenen-Stimmung: Aktivieren blendet auf den Ton der Szene über', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Stimmung', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const upload = async (name: string): Promise<string> => {
    const r = await api.post(`/api/adventures/${adv.id}/assets`, {
      multipart: { file: { name: `${name}.wav`, mimeType: 'audio/wav', buffer: silentWav() } },
    });
    expect(r.ok()).toBe(true);
    return ((await r.json()) as { asset: { id: string } }).asset.id;
  };
  const tavernSong = await upload('Schenke');
  const cryptSong = await upload('Grabgesang');

  const pCtx = await browser.newContext();
  await trackAudio(pCtx);
  expect(
    (await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } })).ok(),
  ).toBe(true);

  const gm = await gmCtx.newPage();
  await gm.goto(`${baseURL}/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Szene' }).click();
  for (const name of ['Schenke', 'Gruft']) {
    await gm.getByLabel('Name der Szene').fill(name);
    await gm.getByRole('button', { name: '+ Neue Szene' }).click();
    await expect(gm.locator('.scene-list')).toContainText(name);
  }

  const player = await pCtx.newPage();
  await player.goto(`${baseURL}/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Musik' }).click();
  await player
    .getByRole('button', { name: /Ton an/ })
    .first()
    .click();

  // Schenke (aktiv): Titel wählen und gleich abspielen.
  const scene = (name: string) => gm.locator('.scene-list li').filter({ hasText: name });
  await scene('Schenke').getByRole('button', { name: 'Schenke' }).click();
  await gm.getByTestId('mood-music').selectOption(tavernSong);
  await gm.getByRole('button', { name: 'Jetzt für alle abspielen' }).click();
  await expect.poll(async () => (await playing(player)).map((s) => s.src)).toHaveLength(1);
  expect((await playing(player))[0]!.src).toContain(tavernSong);

  // Gruft vorbereiten: Der Ton läuft dabei weiter.
  await scene('Gruft').getByRole('button', { name: 'Gruft' }).click();
  await gm.getByTestId('mood-music').selectOption(cryptSong);
  await expect(gm.getByTestId('mood-music')).toHaveValue(cryptSong);
  expect((await playing(player))[0]!.src).toContain(tavernSong);

  // Zeigen: kurz laufen beide, danach nur noch der neue mit voller Lautstärke.
  await scene('Gruft').getByRole('button', { name: 'Den Spielern zeigen' }).click();
  await expect.poll(async () => (await playing(player)).length, { intervals: [50] }).toBe(2);
  await expect
    .poll(async () => {
      const now = await playing(player);
      return now.length === 1 && now[0]!.src.includes(cryptSong) && now[0]!.volume > 0.4;
    })
    .toBe(true);
});
