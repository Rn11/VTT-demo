import { expect, test } from './test';
import { loginGm } from './gm-login';

/* Läuft nach table.spec (Dateiname), das das Konto einrichtet. Personen und Orte (#230). */

test('Personen und Orte: vorbereiten, aufdecken, gemeinsam anmerken', async ({ browser }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Verzeichnis', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('button', { name: 'Verstanden' }).click();
  await gm.getByRole('tab', { name: 'Tagebuch' }).click();
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('button', { name: 'Verstanden' }).click();

  const create = async (kind: string, name: string, line: string, place?: string) => {
    await gm.getByRole('button', { name: 'Neue Person oder Ort' }).click();
    const form = gm.getByRole('dialog');
    await form.getByLabel('Art').selectOption({ label: kind });
    await form.getByLabel('Name', { exact: true }).fill(name);
    await form.getByLabel('Ein Satz für alle').fill(line);
    if (place)
      await form.getByRole('combobox', { name: 'Ort', exact: true }).selectOption({ label: place });
    await form.getByRole('textbox', { name: 'Nur für die Spielleitung' }).fill('Ist ein Vampir.');
    await form.getByRole('button', { name: 'Anlegen' }).click();
    await expect(form).toHaveCount(0);
  };
  await create('Ort', 'Schloss Orlok', 'Hoch über dem Pass.');
  await create('Person', 'Graf Orlok', 'Blass und höflich.', 'Schloss Orlok (verdeckt)');
  await expect(gm.getByTestId('lore')).toHaveCount(2);
  await player.getByRole('tab', { name: 'Tagebuch' }).click();
  await expect(player.getByText('Personen und Orte')).toHaveCount(0);
  await player.getByRole('tab', { name: 'Protokoll' }).click();

  await gm.getByRole('button', { name: 'Graf Orlok' }).click();
  const sharing = gm.getByRole('dialog').getByRole('combobox', { name: 'Sichtbar für' });
  await sharing.selectOption({ label: 'Ausgewählte Spieler' });
  // Das Häkchen folgt erst der Antwort des Servers: `check()` prüfte zu früh.
  const alex = gm.getByRole('dialog').getByRole('checkbox', { name: 'Alex' });
  await alex.click();
  await expect(alex).toBeChecked();

  // Neues steht am Reiter und am Eintrag; der verdeckte Ort bleibt ungenannt.
  const tab = player.getByRole('tab', { name: 'Tagebuch' });
  await expect(tab.locator('.badge')).toHaveText('1');
  await tab.click();
  await expect(player.getByTestId('lore')).toContainText('neu');
  await expect(player.getByTestId('lore')).toContainText('nicht allen bekannt');
  await player.getByRole('button', { name: 'Graf Orlok' }).click();
  const view = player.getByTestId('lore-view');
  await expect(view).toContainText('Blass und höflich.');
  await expect(view).not.toContainText('Schloss');
  await expect(view).not.toContainText('Vampir');

  await view.getByRole('textbox', { name: 'Neue Anmerkung für alle' }).fill('Kein Spiegelbild!');
  await view.getByRole('button', { name: 'Anmerken' }).click();
  await expect(gm.getByTestId('lore-remark')).toContainText('Alex: Kein Spiegelbild!');
  await player.screenshot({ path: test.info().outputPath('personen-handy.png') });
  await gm.screenshot({ path: test.info().outputPath('personen-sl.png') });

  // Wieder verdeckt: Das offene Fenster schließt sich beim Spieler.
  await sharing.selectOption({ label: 'Niemand (noch verdeckt)' });
  await expect(player.getByTestId('lore-view')).toHaveCount(0);
  await expect(player.getByTestId('lore')).toHaveCount(0);
  await gmCtx.close();
  await pCtx.close();
});

test('Personen und Orte: aus dem Handout übernehmen', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Verzeichnis 2', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string };
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('button', { name: 'Verstanden' }).click();
  await gm.getByRole('tab', { name: 'Handouts' }).click();
  await gm.getByRole('button', { name: 'Neues Handout' }).click();
  await gm.getByLabel('Titel').fill('Schloss Orlok');
  await gm.getByRole('button', { name: 'Anlegen' }).click();

  await gm.getByRole('button', { name: 'Ins Verzeichnis' }).click();
  const form = gm.getByRole('dialog');
  await expect(form.getByLabel('Name', { exact: true })).toHaveValue('Schloss Orlok');
  // Das Handout ist noch verdeckt, also beginnt auch der Eintrag so.
  const reveal = form.getByRole('combobox', { name: 'Sichtbar für' });
  await expect(reveal).toHaveValue('none');
  await reveal.selectOption('all');
  await form.getByLabel('Art').selectOption({ label: 'Ort' });
  await form.getByRole('button', { name: 'Anlegen' }).click();
  await gm.getByRole('button', { name: 'Im Verzeichnis' }).click();
  await expect(gm.getByTestId('lore-view')).toContainText('Ort');
  await expect(gm.getByRole('dialog').getByRole('combobox', { name: 'Sichtbar für' })).toHaveValue(
    'all',
  );
  await gmCtx.close();
});
