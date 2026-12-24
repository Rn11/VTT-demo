import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Monster aus Text (#208): einfügen,
 * im Editor prüfen, speichern, auf die Karte setzen. Der Werteblock ist selbst geschrieben.
 */

const BLOCK = `Moorkrabbe
Großes Tier, gesinnungslos
Rüstungsklasse 14 (natürliche Rüstung)
Trefferpunkte 45 (6W10 + 12)
Bewegungsrate 9 m, Schwimmen 12 m
STR GES KON INT WEI CHA
16 (+3) 12 (+1) 14 (+2) 2 (–4) 10 (+0) 3 (–4)
Fertigkeiten Heimlichkeit +5, Knotenkunde +2
Sinne Dunkelsicht 18 m, passive Wahrnehmung 10
Herausforderungsgrad 2 (450 EP)
Aktionen
Mehrfachangriff. Die Krabbe führt zwei Angriffe mit ihren Scheren aus.
Schere. Nahkampfwaffenangriff: +5 auf Treffer, Reichweite 1,5 m, ein
Ziel. Treffer: 10 (2W6 + 3) Wuchtschaden, und das Ziel muss einen
Stärkerettungswurf gegen SG 13 bestehen oder ist liegend.`;

test('Monster aus eingefügtem Text anlegen', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  expect(await loginGm(ctx)).toBe(true);
  const res = await ctx.request.post('/api/adventures', {
    data: { name: 'Werteblock', samples: true },
  });
  const adv = (await res.json()).adventure as { id: string };
  const gm = await ctx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await expect(gm.getByTestId('map').locator('canvas')).toBeVisible();
  await gm.getByRole('tab', { name: 'Kompendium' }).click();
  await gm.getByRole('button', { name: 'Aus Text einfügen' }).click();

  const dialog = gm.getByRole('dialog');
  await dialog.getByLabel('Werteblock').fill('Nur eine Geschichte.');
  await dialog.getByRole('button', { name: 'Auslesen' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Kein Werteblock erkannt');
  await dialog.getByLabel('Werteblock').fill(BLOCK);
  await dialog.getByRole('button', { name: 'Auslesen' }).click();

  await expect(dialog.getByTestId('statblock-note')).toContainText('Knotenkunde +2');
  await expect(dialog.getByLabel('Name', { exact: true }).first()).toHaveValue('Moorkrabbe');
  await expect(dialog.getByTestId('monster-bonuses')).toHaveValue('Heimlichkeit +5');
  // Zurück zum Text behält ihn.
  await dialog.getByRole('button', { name: 'Text ändern' }).click();
  await expect(dialog.getByLabel('Werteblock')).toHaveValue(BLOCK);
  await dialog.getByRole('button', { name: 'Auslesen' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();

  await gm.getByLabel(/^Suchen/).fill('Moorkrabbe');
  const entry = gm.getByTestId('comp-entry');
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText('Großes Tier');
  await expect(entry).toContainText('HG 2');
  await entry
    .getByRole('button', { name: /Moorkrabbe/ })
    .first()
    .click();
  await expect(entry).toContainText('2W6+3');
  await gm.getByRole('button', { name: 'Auf Karte setzen' }).click();
  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  await expect(gm.getByText('Moorkrabbe').first()).toBeVisible();
  await ctx.close();
});
