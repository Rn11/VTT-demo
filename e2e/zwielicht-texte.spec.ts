import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Texte formatieren (#114): SL schreibt
 * mit den Knöpfen, Spieler sehen Handout und Kartennotiz formatiert, HTML bleibt Text.
 * Dazu: Kopfzeile der SL bleibt mit drei Mitspielern bei 1400 px einzeilig.
 */

test('Texte formatieren und einzeilige Kopfzeile', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 850 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', {
        data: { name: 'Fluch von Falkenstein', samples: false },
      })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const contexts = await Promise.all(
    ['Alex', 'Brunhilde', 'Cornelius'].map(() => browser.newContext()),
  );
  for (const [i, name] of ['Alex', 'Brunhilde', 'Cornelius'].entries())
    await contexts[i]!.request.post(`/api/join/${adv.inviteToken}`, { data: { name } });
  const pCtx = contexts[0]!;

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  await act({ type: 'scene.create', name: 'Der Thronsaal' }, (m) => m.type === 'upsert');
  await act(
    {
      type: 'handout.create',
      title: 'Brief',
      body: '# An den Rat\n> Die Halle ist **kalt**.\n\n- Gold\n- Silber\n\n| Ware | Preis |\n| --- | --- |\n| Seil | 1 |\n\n<b>roh</b>',
      assetId: null,
      folder: '',
    },
    (m) => m.type === 'upsert' && m.kind === 'handout',
  );
  ws.close();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await expect(gm.locator('.presence li')).toHaveCount(4);
  const middle = async (name: string) => {
    const box = (await gm.locator('.topbar').getByRole('button', { name }).boundingBox())!;
    return box.y + box.height / 2;
  };
  expect(Math.abs((await middle('Zur Übersicht')) - (await middle('Mehr')))).toBeLessThan(4);
  await gm.screenshot({ path: test.info().outputPath('kopfzeile.png') });

  // Notiz: Knopf fett, Vorschau, wieder bearbeiten.
  await gm.getByRole('tab', { name: 'Notizen' }).click();
  await gm.getByRole('button', { name: '+ Neue Notiz' }).click();
  const note = gm.locator('.card.note');
  const area = note.getByRole('textbox', { name: 'Text' });
  await area.fill('Baron');
  await area.selectText();
  await note.getByRole('button', { name: 'Fett' }).click();
  await expect(area).toHaveValue('**Baron**');
  await expect(area).toBeFocused();
  await note.getByRole('button', { name: 'Vorschau' }).click();
  await expect(note.locator('.md strong')).toHaveText('Baron');
  await gm.reload();
  await gm.getByRole('tab', { name: 'Notizen' }).click();
  await expect(note.locator('.md strong')).toHaveText('Baron');
  await note.getByRole('button', { name: 'Bearbeiten: Text' }).click();
  await expect(area).toBeFocused();

  // Handout aufdecken: Spieler sieht es formatiert.
  await gm.getByRole('tab', { name: 'Handouts' }).click();
  await gm.getByTestId('handout').getByRole('combobox').selectOption('all');
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: /Handouts/ }).click();
  await expect(player.getByTestId('handout').locator('.clamp')).toContainText('An den Rat');
  await expect(player.getByTestId('handout').locator('.clamp')).not.toContainText('#');
  await player.getByTestId('handout').click();
  const view = player.getByRole('dialog');
  await expect(view.getByRole('heading', { name: 'An den Rat' })).toBeVisible();
  await expect(view.locator('.read-aloud strong')).toHaveText('kalt');
  await expect(view.getByRole('listitem')).toHaveCount(2);
  await expect(view.getByRole('columnheader')).toHaveText(['Ware', 'Preis']);
  await expect(view).toContainText('<b>roh</b>');
  await player.screenshot({ path: test.info().outputPath('handout.png') });

  await Promise.all([gmCtx, ...contexts].map((c) => c.close()));
});
