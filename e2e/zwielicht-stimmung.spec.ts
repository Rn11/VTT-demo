import { expect, test, type Page } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Szenen-Stimmung: Die SL gibt der
 * Gruft eigenen Ton; beim Zeigen der Szene blendet beim Spieler der alte Titel aus und der neue ein.
 */

/** Zwei Minuten Stille als WAV. */
function silentWav(seconds = 120, rate = 8000): Buffer {
  const samples = seconds * rate;
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + samples, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write('data', 36);
  head.writeUInt32LE(samples, 40);
  return Buffer.concat([head, Buffer.alloc(samples, 128)]);
}

type Sound = { src: string; volume: number };
/** Gerade laufende Audio-Elemente der Seite (siehe addInitScript). */
const playing = (page: Page): Promise<Sound[]> =>
  page.evaluate(() =>
    (window as unknown as { __audios: HTMLAudioElement[] }).__audios
      .filter((el) => !el.paused)
      .map((el) => ({ src: el.src, volume: el.volume })),
  );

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
  await pCtx.addInitScript(() => {
    const all: HTMLAudioElement[] = [];
    (window as unknown as { __audios: HTMLAudioElement[] }).__audios = all;
    const Native = window.Audio;
    window.Audio = function (src?: string) {
      const el = new Native(src);
      all.push(el);
      return el;
    } as unknown as typeof Audio;
  });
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
