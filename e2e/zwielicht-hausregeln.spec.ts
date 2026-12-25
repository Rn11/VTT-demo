import { expect, test } from './test';
import { loginGm } from './gm-login';

/* Läuft nach table.spec (Dateiname), das das Konto einrichtet. Hausregeln und geteilte Notizen (#250). */

test('Hausregeln in Regelhilfe und Suche, Hinweis auf geteilte Notiz', async ({ browser }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Hausregeln', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const [gm, player] = [await gmCtx.newPage(), await pCtx.newPage()];
  for (const page of [gm, player]) {
    await page.goto(`/a/${adv.id}`);
    await page.getByRole('button', { name: 'Verstanden' }).click();
  }

  await gm.getByRole('button', { name: 'Mehr', exact: true }).click();
  await gm.getByRole('button', { name: 'SL-Schirm' }).click();
  const create = async (title: string, text: string, all: boolean) => {
    await gm.getByRole('button', { name: 'Neue Hausregel' }).click();
    const form = gm.getByRole('dialog');
    await form.getByLabel('Titel').fill(title);
    await form.getByRole('textbox', { name: 'Text' }).fill(text);
    await form.getByRole('checkbox', { name: 'Für alle Spieler' }).setChecked(all);
    await form.getByRole('button', { name: 'Anlegen' }).click();
  };
  await create('Kritische Treffer', 'Ein Würfel zählt **voll**. Siehe [[Deckung]].', true);
  await create('Heimliche Patzer', 'Bei 1 würfelt die SL auf der Tabelle.', false);
  await expect(gm.getByTestId('rule-card').filter({ hasText: 'Heimliche Patzer' })).toContainText(
    'Nur auf dem SL-Schirm',
  );
  await gm.screenshot({ path: test.info().outputPath('hausregeln-sl.png') });
  await gm.keyboard.press('Escape');

  await player.keyboard.press('Control+k');
  const search = player.getByRole('dialog');
  await search.getByRole('combobox').fill('patzer');
  await expect(search.getByText('Heimliche Patzer')).toHaveCount(0);
  await search.getByRole('combobox').fill('kritische tr');
  await expect(search.getByText('Kritische Treffer').first()).toBeVisible();
  await player.keyboard.press('Enter');
  const card = player.getByTestId('rule-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Ein Würfel zählt voll.');
  await player.screenshot({ path: test.info().outputPath('hausregel-handy.png') });
  await card.getByRole('button', { name: 'Deckung' }).click();
  await expect(card.getByRole('heading', { name: 'Deckung' })).toBeVisible();
  await player.keyboard.press('Escape');

  await player.getByRole('tab', { name: 'Notizen' }).click();
  await player.getByRole('button', { name: 'Neue Notiz' }).click();
  await player.getByRole('checkbox', { name: 'mit der Spielleitung teilen' }).click();
  await expect(gm.getByRole('tab', { name: 'Notizen' }).locator('.badge')).toHaveText('1');
  await gm.getByTestId('alerts').getByRole('button', { name: 'Alex teilt eine Notiz' }).click();
  await expect(gm.getByTestId('player-note')).toContainText('neu');
  await expect(gm.getByRole('tab', { name: 'Notizen' }).locator('.badge')).toHaveCount(0);
  await gmCtx.close();
  await pCtx.close();
});
