import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Sitzung vorbereiten (#153): Die SL
 * stellt am Handy einen Ablaufplan zusammen und startet ihn, Aufgaben sieht der Spieler erst nach
 * der Freigabe.
 */

const PHONE = { width: 390, height: 844 };

test('Ablaufplan starten, Aufgabe freigeben und abschließen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true });
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Vorbereitung', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const alexCtx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await alexCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const made = (m: { type: string }) => m.type === 'upsert';
  await act({ type: 'scene.create', name: 'Taverne' }, made);
  await act({ type: 'scene.create', name: 'Krypta' }, made);
  await act({ type: 'handout.create', title: 'Brief', body: 'Komm allein.', assetId: null }, made);
  ws.close();

  const alex = await alexCtx.newPage();
  await alex.goto(`/a/${adv.id}`);
  await alex.getByRole('tab', { name: 'Tagebuch' }).click();
  await expect(alex.getByRole('heading', { name: 'Tagebuch' })).toBeVisible();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Notizen' }).click();
  const add = gm.getByRole('button', { name: 'Schritt anlegen' });
  const steps = gm.getByTestId('plan-step');
  await gm.getByLabel('Ziel', { exact: true }).selectOption('Krypta');
  await gm.getByLabel('Stichwort für den neuen Schritt').fill('nach der Rast');
  await add.click();
  await expect(steps).toHaveCount(1);
  await gm.getByLabel('Art des Schritts').selectOption('Handout');
  await add.click();
  await expect(steps).toHaveCount(2);
  await gm.getByLabel('Art des Schritts').selectOption('Merkzettel');
  await expect(add).toBeDisabled();
  await gm.getByLabel('Stichwort für den neuen Schritt').fill('Pause machen');
  await add.click();
  await expect(steps).toHaveCount(3);
  await gm.getByRole('button', { name: 'Nach oben: Brief' }).click();
  await expect(steps.first()).toContainText('Brief');
  // Oben angekommen ist ↑ gesperrt: Der Fokus geht auf ↓ statt verloren.
  await expect(gm.getByRole('button', { name: 'Nach unten: Brief' })).toBeFocused();
  const overflow = await gm.locator('.tab-body').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await gm.getByRole('button', { name: 'Zeigen: Krypta' }).click();
  await expect(gm.getByLabel('Erledigt: Krypta')).toBeChecked();
  await expect(alex.locator('.scene-live')).toHaveText('Krypta');
  await gm.getByRole('button', { name: 'Freigeben: Brief' }).click();
  await expect(gm.getByRole('button', { name: 'Noch einmal: Brief' })).toBeVisible();
  await gm.getByRole('button', { name: '2 erledigte entfernen' }).click();
  await expect(steps).toHaveCount(1);

  await gm.getByRole('tab', { name: 'Tagebuch' }).click();
  await gm.getByRole('button', { name: '+ Neue Aufgabe' }).click();
  const title = gm.getByLabel('Titel: Neue Aufgabe');
  await title.fill('Den Baron finden');
  await title.press('Tab');
  await expect(gm.getByLabel('Titel: Den Baron finden')).toBeVisible();
  await expect(alex.getByTestId('quest')).toHaveCount(0);
  // Der Haken folgt erst der Antwort des Servers: `check()` prüfte zu früh.
  await gm.getByLabel('Für Spieler sichtbar').click();
  await expect(alex.getByTestId('quest')).toContainText('Den Baron finden');
  await gm.getByLabel('Stand: Den Baron finden').selectOption('erledigt');
  await expect(alex.getByTestId('quest')).toContainText('erledigt');
  await alex.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(alex.getByText('Aufgabe erledigt: Den Baron finden')).toBeVisible();
});
