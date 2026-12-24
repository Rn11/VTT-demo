import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Stäbe mit mehreren Zaubern (#191):
 * Der Spieler legt am Handy eine Schriftrolle in den Bogen, wirkt sie und Zauber des Stabs.
 */

const PHONE = { width: 390, height: 844 };
const STAFF = 'Stab der Heilung';

test('Zauber eines Stabs und eine Schriftrolle wirken', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Stäbe', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const alexCtx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true });
  await alexCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';
  const ownerPlayerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const made = await act(
    { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId },
    isSheet,
  );
  const id = (made.item as { id: string }).id;
  // Kann Grad 3 selbst wirken: keine Probe zum Lesen.
  await act({ type: 'character.update', id, values: { class: 'Magier 5' } }, isSheet);
  const target = { kind: 'character', id };
  await act({ type: 'compendium.give', entryId: 'srd-i-staff-of-healing', target }, isSheet);
  await act({ type: 'compendium.give', entryId: 'srd-i-staff-of-power', target }, isSheet);

  const page = await alexCtx.newPage();
  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: 'Kompendium' }).click();
  await page.getByRole('button', { name: 'Zauber', exact: true }).click();
  await page.getByPlaceholder(/suchen/i).fill('Feuerball');
  await page.getByText('Feuerball', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Als Schriftrolle' }).click();
  await expect(page.getByText('Schriftrolle: Feuerball liegt jetzt bei Ada.')).toBeVisible();

  await page.getByRole('tab', { name: 'Charaktere' }).click();
  await page.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ada' });
  const item = (name: string) =>
    dialog.locator('.sheet-item').filter({ has: page.locator(`input[value="${name}"]`) });
  const staff = item(STAFF);
  const cure = staff.getByTestId('item-spell-Wunden heilen');
  // Erst nach der Einstimmung.
  await expect(cure.getByTestId('quick-heal')).toBeDisabled();
  await staff.getByRole('button', { name: /^Einstimmen/ }).click();
  await cure.getByLabel('Grad: Wunden heilen').selectOption('3');
  await cure.getByTestId('quick-heal').click();
  await expect(staff.getByLabel('Nutzungen übrig')).toHaveValue('7');
  await staff
    .getByTestId('item-spell-Schwache Genesung')
    .getByRole('button', { name: 'Wirken' })
    .click();
  await expect(staff.getByLabel('Nutzungen übrig')).toHaveValue('5');

  const scroll = item('Schriftrolle: Feuerball');
  await scroll.getByRole('button', { name: 'Wirken' }).click();
  await expect(scroll.getByLabel('Anzahl')).toHaveValue('0');
  await expect(scroll.getByRole('button', { name: 'Wirken' })).toBeDisabled();

  const power = item('Stab der Macht');
  await power.getByRole('button', { name: /^Einstimmen/ }).click();
  await power.getByTestId('item-spells').locator('summary').first().click();
  const body = dialog.locator('.modal-body');
  if (process.env['SHOT']) {
    await staff.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env['SHOT']}-stab.png` });
    await power.getByTestId('item-spells').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env['SHOT']}-macht.png` });
  }
  expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(page.getByText('Wunden heilen (Stab der Heilung) (Grad 3)').first()).toBeVisible();
  await expect(page.getByText('Feuerball (Schriftrolle) (Grad 3)').first()).toBeVisible();
  ws.close();
});
