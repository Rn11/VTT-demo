import { expect, test } from './test';
import { loginGm } from './gm-login';
import { playing, silentWav, trackAudio } from './sound';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Klangbrett: Kachel anlegen, per Klick
 * und Taste auslösen. Aufgeteilte Gruppe: Alex hört die Gruft, die SL steuert beide Teile getrennt.
 */

test('Klangbrett und Ton je Teilgruppe', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Klang', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const upload = async (name: string): Promise<string> => {
    const r = await api.post(`/api/adventures/${adv.id}/assets`, {
      multipart: { file: { name: `${name}.wav`, mimeType: 'audio/wav', buffer: silentWav() } },
    });
    expect(r.ok()).toBe(true);
    return ((await r.json()) as { asset: { id: string } }).asset.id;
  };
  const song = await upload('Schenke');
  const thunder = await upload('Donner');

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
  const sources = async () => (await playing(player)).map((s) => s.src);
  const count = async (id: string) => (await sources()).filter((src) => src.includes(id)).length;

  // Kachel anlegen, per Klick und per Taste auslösen.
  await gm.getByRole('tab', { name: 'Musik' }).click();
  await gm.getByRole('button', { name: '+ Kachel' }).click();
  const dialog = gm.getByRole('dialog');
  await dialog.getByLabel('Geräusch').selectOption(thunder);
  await dialog.getByLabel('Taste').selectOption('d');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  const tile = gm.getByTestId('soundboard').getByRole('button', { name: /Donner/ });
  await tile.click();
  await expect.poll(() => count(thunder)).toBe(1);
  await gm.keyboard.press('Shift+D');
  await expect.poll(() => count(thunder)).toBe(2);
  await expect(player.getByTestId('soundboard')).toHaveCount(0);

  // Alex allein in die Gruft: Musik der Gruft hört nur Alex, ein Geräusch der Gruppe nicht.
  await gm.getByRole('tab', { name: 'Spieler' }).click();
  await gm.getByTestId('player-scene').selectOption({ label: 'Gruft' });
  await gm.getByRole('tab', { name: 'Musik' }).click();
  const targets = gm.getByTestId('audio-targets');
  await expect(targets.getByRole('button', { name: 'Gruppe' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await tile.click();
  await targets.getByRole('button', { name: 'Gruft (Alex)' }).click();
  await gm.getByRole('button', { name: 'Abspielen auf Musik: Schenke' }).click();
  await expect.poll(() => count(song)).toBe(1);
  expect(await count(thunder)).toBe(2);
  const music = gm.getByTestId('channel-music');
  await expect(music).toContainText('Eigener Ton dieser Teilgruppe');
  await targets.getByRole('button', { name: 'Gruppe' }).click();
  await expect(music).toContainText('Gerade läuft nichts.');

  // Einzelnes Geräusch abbrechen: verklingt bei Alex.
  const running = gm.getByTestId('running-sounds');
  const stop = running.getByRole('button', { name: 'Donner stoppen' });
  await expect(stop).toHaveCount(3);
  await stop.first().click();
  await expect.poll(() => count(thunder)).toBe(1);
  await running.getByRole('button', { name: 'Alle stoppen' }).click();
  await expect.poll(() => count(thunder)).toBe(0);
  await expect(running).toHaveCount(0);

  // Kachel in Schleife für die Gruft: Klick an, Taste aus; nach dem Neuladen läuft sie bei Alex weiter.
  await gm.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  await tile.click();
  await dialog.getByLabel(/In Schleife/).check();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await gm.getByRole('button', { name: 'Fertig', exact: true }).click();
  await targets.getByRole('button', { name: 'Gruft (Alex)' }).click();
  await tile.click();
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => count(thunder)).toBe(1);
  await player.reload();
  await player.getByRole('tab', { name: 'Musik' }).click();
  await player
    .getByRole('button', { name: /Ton an/ })
    .first()
    .click();
  await expect.poll(() => count(thunder)).toBe(1);
  await gm.keyboard.press('Shift+D');
  await expect(tile).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => count(thunder)).toBe(0);

  // Zurück zur Gruppe: Die Musik der Gruft blendet aus, die Auswahl verschwindet.
  await gm.getByRole('tab', { name: 'Spieler' }).click();
  await gm.getByTestId('player-scene').selectOption('');
  await expect.poll(() => count(song)).toBe(0);
  await gm.getByRole('tab', { name: 'Musik' }).click();
  await expect(targets).toHaveCount(0);
});
