import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Video als Handout beim Spieler
 * (am Handy), animiertes WebP auf der Bühne: läuft, lässt sich anhalten, ohne die Bühne zu
 * schließen; „Weniger Bewegung“ startet mit dem Standbild.
 */

const WEBM = path.resolve(import.meta.dirname, 'fixtures/rot-blau.webm');

const ready = (page: Page) =>
  page.waitForFunction(() => Boolean((window as unknown as { __vttMap?: unknown }).__vttMap));

function animatedWebp(): Promise<Buffer> {
  const size = 64;
  const px = Buffer.alloc(size * size * 2 * 3, 255);
  px.fill(0, 0, size * size * 3);
  return sharp(px, { raw: { width: size, height: size * 2, channels: 3, pageHeight: size } })
    .webp({ delay: [300, 300], loop: 0 })
    .toBuffer();
}

test('Bewegte Handouts: Video beim Spieler, animiertes Bild auf der Bühne', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Kino', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  // „Automatisch“ stuft auf langsamen CI-Rechnern auf „Niedrig“ herab, dann gilt das Standbild.
  await pCtx.addInitScript(() => localStorage.setItem('vtt.quality', 'high'));

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const isUpsert = (kind: string) => (m: Msg) => m.type === 'upsert' && m.kind === kind;
  const s = await act({ type: 'scene.create', name: 'Saal' }, isUpsert('scene'));
  await act({ type: 'scene.activate', id: (s.item as { id: string }).id }, isUpsert('adventure'));

  const poster = await sharp({
    create: { width: 320, height: 240, channels: 3, background: '#f00' },
  })
    .png()
    .toBuffer();
  const upload = async (multipart: Record<string, unknown>) => {
    const r = await gmCtx.request.post(`/api/adventures/${adv.id}/assets`, {
      multipart: multipart as never,
    });
    return ((await r.json()) as { asset: { id: string } }).asset.id;
  };
  const video = await upload({
    file: { name: 'film.webm', mimeType: 'video/webm', buffer: readFileSync(WEBM) },
    poster: { name: 'poster.png', mimeType: 'image/png', buffer: poster },
  });
  const picture = await upload({
    file: { name: 'feuer.webp', mimeType: 'image/webp', buffer: await animatedWebp() },
  });

  const h = await act(
    { type: 'handout.create', title: 'Vision', body: '', assetId: video },
    isUpsert('handout'),
  );
  await act(
    { type: 'handout.update', id: (h.item as { id: string }).id, visibility: 'all' },
    isUpsert('handout'),
  );

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await ready(player);
  await player.getByRole('tab', { name: 'Handouts' }).click();
  await player.getByTestId('handout').click();
  const film = player.locator('.handout-view video');
  const time = () => film.evaluate((v: HTMLVideoElement) => v.currentTime);
  await expect.poll(time).toBeGreaterThan(0);
  expect(await film.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
  // Datei ohne Tonspur: kein Ton-Knopf.
  await expect(player.getByTestId('moving-sound')).toHaveCount(0);
  const box = (await film.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await player.getByTestId('moving-play').click();
  await expect(player.getByTestId('moving-play')).toHaveText('Abspielen');
  const stopped = await time();
  await player.waitForTimeout(300);
  expect(await time()).toBe(stopped);
  await player.keyboard.press('Escape');

  // Bühne: Pause wechselt aufs Standbild, ohne die Bühne zu schließen; Klick aufs Bild schließt.
  const show = () =>
    act(
      { type: 'stage.show', handoutId: null, assetId: picture, playerIds: null },
      (m) => m.type === 'stage',
    );
  await show();
  const stage = player.getByTestId('stage');
  await expect(stage.locator('img')).toHaveAttribute('src', /anim=1/);
  await stage.getByTestId('moving-play').click();
  await expect(stage.locator('img')).not.toHaveAttribute('src', /anim=1/);
  await stage.locator('img').click();
  await expect(stage).toBeHidden();

  // „Weniger Bewegung“: Standbild zuerst, Abspielen von Hand.
  await player.evaluate(() => localStorage.setItem('vtt.reduceMotion', 'on'));
  await player.reload();
  await ready(player);
  await show();
  await expect(stage.getByTestId('moving-play')).toHaveText('Abspielen');
  await expect(stage.locator('img')).not.toHaveAttribute('src', /anim=1/);
  await stage.getByTestId('moving-play').click();
  await expect(stage.locator('img')).toHaveAttribute('src', /anim=1/);

  ws.close();
});
