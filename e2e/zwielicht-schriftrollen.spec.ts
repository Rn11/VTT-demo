import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Probe auf eine Textzeile aus
 * „Weitere Fertigkeiten“ anfordern und als Makro (#213); Schriftrolle zu hohen Grades erst lesen.
 */

const PHONE = { width: 390, height: 844 };
const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';

test('Probe auf eine Textzeile und Schriftrolle zu hohen Grades', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Rollen', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const alexCtx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true });
  await alexCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const ownerPlayerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const create = async (name: string, templateId: string, values: object) => {
    const made = await act({ type: 'character.create', name, templateId, ownerPlayerId }, isSheet);
    const { id } = made.item as { id: string };
    await act({ type: 'character.update', id, values }, isSheet);
    return id;
  };
  await create('Ivy', 'coc7', { otherSkills: 'Latein 40 %' });
  await create('Max', 'coc7', { otherSkills: 'Reiten 30 %' });

  const page = await alexCtx.newPage();
  await test.step('Probe auf „Latein“', async () => {
    const gm = await gmCtx.newPage();
    await gm.goto(`/a/${adv.id}`);
    await gm.getByRole('tab', { name: 'Protokoll' }).click();
    await gm.getByRole('button', { name: /Probe anfordern/ }).click();
    const form = gm.getByTestId('check-request');
    await form.getByTestId('check-field').selectOption({ label: 'Latein' });
    await expect(form.getByRole('checkbox', { name: 'Ivy' })).toBeChecked();
    await expect(form.getByRole('checkbox', { name: 'Max' })).toHaveCount(0);
    await form.getByTestId('check-send').click();

    await page.goto(`/a/${adv.id}`);
    await page.getByRole('tab', { name: 'Protokoll' }).click();
    const log = page.getByTestId('check-log').last();
    await expect(log).toContainText('Latein');
    await log.getByTestId('check-roll').click();
    await expect(log.getByTestId('check-total')).toBeVisible();
    await expect(log).toContainText('≤ 40');
    await gm.close();
  });

  await test.step('Schriftrolle erst lesen, dann wirken', async () => {
    const id = await create('Ada', 'dnd5e', { class: 'Magier 1', spellDc: 50, prof: 2 });
    const target = { kind: 'character', id };
    await act(
      { type: 'compendium.give', entryId: 'srd-s-fireball', scroll: true, target },
      isSheet,
    );
    await page.getByRole('tab', { name: 'Charaktere' }).click();
    await page.getByTestId('character').filter({ hasText: 'Ada' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ada' });
    const spell = dialog.getByTestId('item-spell-Feuerball');
    await expect(spell).toContainText('SG 13');
    await expect(spell.getByRole('button', { name: 'Wirken' })).toHaveCount(0);
    await spell.scrollIntoViewIfNeeded();
    if (process.env['SHOT']) await page.screenshot({ path: `${process.env['SHOT']}-lesen.png` });
    // Zauber-SG 50: Die Probe gelingt immer.
    await spell.getByTestId('scroll-read').click();
    await expect(spell).toContainText('Entziffert');
    if (process.env['SHOT']) await page.screenshot({ path: `${process.env['SHOT']}-bereit.png` });
    const body = dialog.locator('.modal-body');
    expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await spell.getByRole('button', { name: 'Wirken' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Protokoll' }).click();
    await expect(page.getByText('Schriftrolle lesen: Feuerball (Grad 3)')).toBeVisible();
    await expect(page.getByText('Feuerball (Schriftrolle) (Grad 3)').first()).toBeVisible();
  });
  ws.close();
});
