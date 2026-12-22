import sharp from 'sharp';
import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Eigenes Porträt (#123): Spieler lädt
 * es im Bogen hoch und schneidet es zu, die SL sieht es in der Liste und kann es entfernen.
 */

test('Eigenes Porträt: Spieler lädt hoch, SL entfernt', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Porträt', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };

  const pCtx = await browser.newContext();
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const { ws, act, snapshot } = await gmSocket(pCtx, baseURL!, adv.id);
  await act(
    {
      type: 'character.create',
      name: 'Ada',
      templateId: 'free',
      ownerPlayerId: snapshot.players.find((p) => p.name === 'Alex')!.id,
    },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  ws.close();

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const sheet = player.getByRole('dialog', { name: 'Ada' });
  await expect(sheet.getByRole('button', { name: 'Porträt hochladen' })).toBeVisible();
  // Größer als die Grenze des Servers: der Zuschnitt verkleinert vorher.
  const buffer = await sharp({
    create: { width: 5000, height: 3000, channels: 3, background: '#3a7' },
  })
    .png()
    .toBuffer();
  const pick = () =>
    sheet
      .getByTestId('portrait-file')
      .setInputFiles({ name: 'ada.png', mimeType: 'image/png', buffer });
  await pick();
  const crop = player.getByRole('dialog', { name: 'Bild zuschneiden' });
  // Esc schließt nur den Zuschnitt, der Bogen bleibt offen; Tab erreicht die Knöpfe im Zuschnitt.
  await expect(crop).toBeVisible();
  await player.keyboard.press('Escape');
  await expect(crop).toBeHidden();
  await expect(sheet).toBeVisible();
  await pick();
  const apply = crop.getByRole('button', { name: 'Übernehmen' });
  await expect(apply).toBeEnabled();
  await crop.getByRole('button', { name: 'Abbrechen' }).focus();
  await player.keyboard.press('Tab');
  await expect(apply).toBeFocused();
  await apply.click();
  await expect(crop).toBeHidden();
  const portrait = sheet.locator('.portrait-thumb');
  await expect(portrait).toBeVisible();
  await expect
    .poll(() => portrait.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  const row = gm.getByTestId('character').filter({ hasText: 'Ada' });
  await expect(row.locator('.portrait-thumb')).toBeVisible();
  await row.click();
  await gm.getByRole('button', { name: 'Porträt entfernen' }).click();
  await expect(portrait).toHaveCount(0);
  await pCtx.close();
  await gmCtx.close();
});
