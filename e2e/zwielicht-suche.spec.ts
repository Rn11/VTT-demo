import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Suche (Strg+K) springt zu Notiz,
 * Kartennotiz und Kompendium; Ordner für Notizen; Spieler finden nur Aufgedecktes.
 */
test('Suche springt zum Treffer, Ordner klappen und lassen sich umbenennen', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Suche', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const upsert = (kind: string) => (m: Msg) => m.type === 'upsert' && m.kind === kind;
  const make = async (msg: Msg, kind: string) =>
    (await act(msg, upsert(kind))).item as { id: string };
  const note = { type: 'note.create', sceneId: null };
  await make({ ...note, title: 'Der Baron', body: 'Liebt Käse', folder: 'Stadt' }, 'note');
  await make({ ...note, title: 'Wetter', body: 'Regen' }, 'note');
  const letter = { type: 'handout.create', body: 'Trefft mich am Hafen', assetId: null };
  const open = await make({ ...letter, title: 'Offener Brief' }, 'handout');
  await make({ ...letter, title: 'Geheimer Brief' }, 'handout');
  await act({ type: 'handout.update', id: open.id, visibility: 'all' }, upsert('handout'));
  const crypt = await make({ type: 'scene.create', name: 'Krypta' }, 'scene');
  const pin = { x: 200, y: 200, title: 'Sarkophag', text: 'Leer', icon: 'info', visible: false };
  await make({ type: 'pin.save', sceneId: crypt.id, pin }, 'scene');
  const hall = await make({ type: 'scene.create', name: 'Halle' }, 'scene');
  await act({ type: 'scene.activate', id: hall.id }, (m) => m.type === 'upsert');

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const field = gm.getByRole('combobox', { name: 'Suche' });
  const hits = gm.getByTestId('search-hit');

  // Ordner zuklappen: bleibt zu, bis die Suche hineinspringt.
  await gm.getByRole('tab', { name: 'Notizen' }).click();
  const folder = gm.getByTestId('folder');
  await folder.locator('summary').click();
  await expect(folder).not.toHaveAttribute('open');
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await gm.keyboard.press('Control+k');
  await field.fill('käse');
  await expect(hits.first()).toContainText('Der Baron');
  await gm.keyboard.press('Enter');
  await expect(field).toHaveCount(0);
  await expect(folder).toHaveAttribute('open');
  await expect(folder.getByRole('textbox', { name: 'Titel' })).toBeInViewport();

  await gm.getByRole('button', { name: 'Ordner umbenennen' }).click();
  await gm.getByRole('textbox', { name: 'Name des Ordners' }).fill('Hafenstadt');
  await gm.keyboard.press('Enter');
  await expect(folder.locator('summary')).toContainText('Hafenstadt');

  // Notiz in den zugeklappten Ordner legen: er geht auf, die Notiz bleibt im Blick.
  await folder.locator('summary').click();
  const weather = gm.locator('.card.note').last();
  await weather.getByRole('combobox', { name: 'Ordner' }).fill('Hafenstadt');
  await gm.keyboard.press('Enter');
  await expect(folder).toHaveAttribute('open');
  await expect(folder.locator('.card.note')).toHaveCount(2);

  // Kartennotiz in einer anderen Szene: wechselt die Szene und öffnet sie.
  await gm.getByRole('button', { name: 'Suche' }).click();
  await field.fill('sarkophag');
  await hits.first().click();
  await expect(gm.getByTestId('pin-panel')).toBeVisible();
  await expect(gm.getByText('Du bearbeitest: Krypta')).toBeVisible();

  // Kompendium: richtige Art, Eintrag aufgeklappt.
  await gm.keyboard.press('Control+k');
  await field.fill('feuerball');
  await hits.filter({ hasText: 'Zauber' }).first().click();
  await expect(gm.locator('.comp-entry.open')).toContainText('Feuerball');

  // Spieler: nur das aufgedeckte Handout, Enter öffnet es.
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect(player.getByRole('button', { name: 'Suche' })).toBeVisible();
  await player.keyboard.press('Control+k');
  await player.getByRole('combobox', { name: 'Suche' }).fill('hafen');
  await expect(player.getByTestId('search-hit')).toHaveCount(1);
  await player.keyboard.press('Enter');
  await expect(player.getByRole('dialog', { name: 'Offener Brief' })).toBeVisible();

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
