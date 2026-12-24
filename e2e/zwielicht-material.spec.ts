import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Eigenes Material (#228): Zauber aus
 * Text anlegen, im zweiten Abenteuer übernehmen, gleichnamige entscheiden, als Datei sichern und
 * wieder einlesen. Alle Texte sind selbst geschrieben.
 */

const SPELL = `Glutpeitsche
Hervorrufung 2. Grades
Zeitaufwand: 1 Aktion
Reichweite: 18 m
Komponenten: V, G
Wirkungsdauer: Unmittelbar
Das Ziel muss einen Geschicklichkeitsrettungswurf ablegen. Bei einem Misserfolg erleidet es
3W6 Feuerschaden, bei einem Erfolg die Hälfte.`;

test('Zauber aus Text, in anderes Abenteuer übernehmen, als Datei sichern', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  expect(await loginGm(ctx)).toBe(true);
  const create = async (name: string) => {
    const res = await ctx.request.post('/api/adventures', { data: { name, samples: false } });
    return ((await res.json()).adventure as { id: string }).id;
  };
  const from = await create('Materialquelle');
  const to = await create('Materialziel');

  const gm = await ctx.newPage();
  await gm.goto(`/a/${from}`);
  await gm.getByRole('tab', { name: 'Kompendium' }).click();
  await gm.getByRole('button', { name: 'Zauber', exact: true }).click();
  await gm.getByRole('button', { name: 'Aus Text einfügen' }).click();
  const dialog = gm.getByRole('dialog');
  await dialog.getByLabel('Beschreibung').fill(SPELL);
  await dialog.getByRole('button', { name: 'Auslesen' }).click();
  await expect(dialog.getByLabel('Name', { exact: true }).first()).toHaveValue('Glutpeitsche');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();

  // Im Ziel gibt es schon einen anderen Zauber gleichen Namens.
  const { ws, act } = await gmSocket(ctx, baseURL!, to);
  const own = {
    ...{ kind: 'spell', name: 'Glutpeitsche', nameEn: '', meta: 'Grad 1', text: 'Alt.', roll: '' },
    ...{ level: 1, uses: null, monster: null, system: 'dnd5e', creature: null, assetId: null },
  };
  await act({ type: 'compendium.create', entry: own }, (m) => m.type === 'upsert');
  ws.close();

  await gm.goto(`/a/${to}`);
  await gm.getByRole('tab', { name: 'Kompendium' }).click();
  await gm.getByRole('button', { name: 'Eigenes Material' }).click();
  await dialog.getByRole('searchbox').fill('Glutpeitsche');
  const source = dialog.getByRole('region', { name: 'Materialquelle' });
  await source.getByRole('button', { name: 'Übernehmen: Glutpeitsche' }).click();
  await expect(dialog.getByTestId('material-same')).toContainText('Glutpeitsche');
  await dialog.getByRole('button', { name: 'Beide', exact: true }).click();
  await expect(dialog.getByRole('status')).toContainText('Neu: 1');

  const download = gm.waitForEvent('download');
  await dialog.getByRole('link', { name: 'Sichern' }).click();
  const file = await (await download).path();
  await dialog.getByTestId('material-file').setInputFiles(file);
  await expect(dialog.getByRole('status')).toContainText('Neu: 0 · ersetzt: 0 · unverändert: 2');
  await gm.keyboard.press('Escape');

  await gm.getByRole('button', { name: 'Zauber', exact: true }).click();
  await gm.getByLabel(/^Suchen/).fill('Glutpeitsche');
  await expect(gm.getByTestId('comp-entry')).toHaveCount(2);
  await expect(gm.getByText('Glutpeitsche (2)')).toBeVisible();
  await ctx.close();
});
