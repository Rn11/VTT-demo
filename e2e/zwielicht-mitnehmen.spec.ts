import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Charakter mitnehmen (#137): Spieler
 * sichert den Bogen am Handy als Datei, die SL lädt ihn in ein anderes Abenteuer; Druckansicht.
 */

const PHONE = { width: 390, height: 844 };

test('Charakter mitnehmen: sichern, laden, drucken', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: PHONE });
  expect(await loginGm(gmCtx)).toBe(true);
  const adventure = async (name: string) => {
    const res = await gmCtx.request.post('/api/adventures', { data: { name, samples: false } });
    return (await res.json()).adventure as { id: string; inviteToken: string };
  };
  const from = await adventure('Aufbruch');
  const to = await adventure('Ankunft');

  const pCtx = await browser.newContext({ viewport: PHONE });
  await pCtx.request.post(`/api/join/${from.inviteToken}`, { data: { name: 'Alex' } });
  const { ws, act, snapshot } = await gmSocket(pCtx, baseURL!, from.id);
  await act(
    {
      type: 'character.create',
      name: 'Ada',
      templateId: 'dnd5e',
      ownerPlayerId: snapshot.players.find((p) => p.name === 'Alex')!.id,
    },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  ws.close();

  const player = await pCtx.newPage();
  await player.goto(`/a/${from.id}`);
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const sheet = player.getByRole('dialog', { name: 'Ada' });
  await sheet.getByLabel('Stärke', { exact: true }).fill('16');
  await sheet.getByLabel('Stärke', { exact: true }).press('Enter');
  await expect(sheet.getByTestId('hint-str')).toHaveText('+3');
  const wide = await sheet.locator('.modal-body').evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(wide).toBe(false);

  const waiting = player.waitForEvent('download');
  await sheet.getByRole('link', { name: 'Als Datei sichern' }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe('Ada.vttchar');
  const file = await download.path();

  // Nur die SL sieht den Knopf zum Laden.
  await player.keyboard.press('Escape');
  await player.getByRole('button', { name: 'Neuer Charakter' }).click();
  await expect(player.getByRole('button', { name: 'Aus Datei laden' })).toHaveCount(0);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${to.id}`);
  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  await gm.getByRole('button', { name: 'Neuer Charakter' }).click();
  const create = gm.getByRole('dialog', { name: 'Neuer Charakter' });
  await expect(create.getByRole('button', { name: 'Aus Datei laden' })).toBeInViewport();
  await create
    .getByTestId('character-file')
    .setInputFiles({ name: 'x.vttchar', mimeType: '', buffer: Buffer.from('{}') });
  await expect(create.getByRole('alert')).toContainText('keine gültige Charakterdatei');
  await create.getByTestId('character-file').setInputFiles(file);
  const copy = gm.getByRole('dialog', { name: 'Ada' });
  await expect(copy.getByLabel('Stärke', { exact: true })).toHaveValue('16');
  await expect(create).toBeHidden();

  // Drucken: nur die Druckfassung steht auf der Seite.
  await gm.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed', '1');
  });
  await copy.getByRole('button', { name: 'Drucken' }).click();
  await expect(gm.locator('body[data-printed]')).toHaveCount(1);
  const paper = gm.getByTestId('print-sheet');
  await expect(paper).toBeHidden();
  await gm.emulateMedia({ media: 'print' });
  await expect(paper).toBeVisible();
  await expect(paper).toContainText('16 (+3)');
  await expect(copy).toBeHidden();
  await pCtx.close();
  await gmCtx.close();
});
