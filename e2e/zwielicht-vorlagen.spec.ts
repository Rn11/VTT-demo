import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Eigene Bogen-Vorlagen (#168): SL baut
 * einen Bogen, die Spielerin legt damit am Handy ihren Charakter an, würfelt und ändert den Balken.
 */

test('Eigene Bogen-Vorlage bauen, benutzen und ändern', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Sterne', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const kimCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await kimCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Kim' } });
  const [gm, kim] = await Promise.all(
    [gmCtx, kimCtx].map(async (ctx) => {
      const page = await ctx.newPage();
      await page.goto(`/a/${adv.id}`);
      return page;
    }),
  );

  // Vorlage bauen: Startabschnitt mit LP-Balken und RK, dazu ein Feld mit Wurf.
  await gm!.getByRole('tab', { name: 'Charaktere' }).click();
  await gm!.getByRole('button', { name: 'Neuer Charakter' }).click();
  await gm!.getByRole('button', { name: 'Eigene Vorlagen' }).click();
  await gm!.getByRole('button', { name: 'Neue Vorlage' }).click();
  const editor = gm!.getByTestId('template-editor');
  const save = editor.getByRole('button', { name: 'Speichern' });
  await expect(save).toBeDisabled();
  await editor.getByLabel('Name', { exact: true }).fill('Sternenfahrer');
  await editor.getByRole('button', { name: 'Feld hinzufügen' }).click();
  const field = editor.getByTestId('template-field').last();
  await field.getByLabel('Bezeichnung', { exact: true }).fill('Technik');
  await field.getByLabel('Wurf', { exact: true }).fill('Unsinn');
  await expect(editor.getByRole('status')).toContainText('Ein Wurf ist ungültig');
  await field.getByLabel('Wurf', { exact: true }).fill('W20+@');
  // Berechnetes Feld (#235): Feld per Liste einfügen, Kreisbezug meldet der Editor.
  await editor.getByRole('button', { name: 'Feld hinzufügen' }).click();
  const shield = editor.getByTestId('template-field').last();
  await shield.getByLabel('Bezeichnung', { exact: true }).fill('Schild');
  const formula = shield.getByLabel('Berechnet aus', { exact: true });
  await formula.fill('@{Schild} + 1');
  await expect(editor.getByRole('status')).toContainText('hängt von sich selbst ab');
  await formula.fill('10 + ');
  await shield.getByLabel('Feld einfügen: Berechnet aus').selectOption({ label: 'Technik' });
  await expect(formula).toHaveValue('10 + @{Technik}');
  await gm!.screenshot({ path: 'test-results/vorlagen-editor.png' });
  await save.click();
  await expect(gm!.getByTestId('sheet-template')).toContainText('Sternenfahrer');

  // Spielerin legt am Handy einen Bogen damit an.
  await kim!.getByRole('tab', { name: 'Charaktere' }).click();
  await kim!.getByRole('button', { name: 'Neuer Charakter' }).click();
  await expect(kim!.getByRole('button', { name: 'Eigene Vorlagen' })).toHaveCount(0);
  await kim!.getByLabel('Name', { exact: true }).fill('Nova');
  await kim!.getByLabel('Bogen-Vorlage').selectOption({ label: 'Sternenfahrer' });
  await kim!.getByRole('button', { name: 'Anlegen' }).click();
  await kim!.getByTestId('character').filter({ hasText: 'Nova' }).click();
  const sheet = kim!.getByRole('dialog', { name: 'Nova' });
  const hp = sheet.getByLabel('Lebenspunkte', { exact: true });
  await hp.fill('7');
  await hp.press('Enter');
  const max = sheet.getByLabel('Lebenspunkte: Maximum');
  await max.fill('8');
  await max.press('Enter');
  const more = sheet.getByRole('button', { name: 'Lebenspunkte +1' });
  await more.click();
  await expect(hp).toHaveValue('8');
  await expect(more).toBeDisabled();
  const tech = sheet.getByLabel('Technik', { exact: true });
  await tech.fill('4');
  await tech.press('Enter');
  const shieldValue = sheet.getByLabel('Schild', { exact: true });
  await expect(shieldValue).toHaveValue('14');
  await expect(shieldValue).toBeDisabled();
  await kim!.screenshot({ path: 'test-results/vorlagen-handy.png' });
  const wide = await sheet.locator('.modal-body').evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(wide).toBe(false);
  await sheet.getByRole('button', { name: 'Würfeln: Technik' }).click();

  // SL benennt das Feld aus dem Bogen heraus um; die Spielerin sieht es sofort, der Wert bleibt.
  await gm!.keyboard.press('Escape');
  await gm!.keyboard.press('Escape');
  await gm!.getByTestId('character').filter({ hasText: 'Nova' }).click();
  await gm!.getByRole('button', { name: 'Vorlage bearbeiten' }).click();
  await editor
    .getByTestId('template-field')
    .nth(2)
    .getByLabel('Bezeichnung', { exact: true })
    .fill('Maschinen');
  await save.click();
  await expect(sheet.getByLabel('Maschinen', { exact: true })).toHaveValue('4');
  await expect(shieldValue).toHaveValue('14');
  await expect(hp).toHaveValue('8');
});
