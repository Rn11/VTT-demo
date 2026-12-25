import { expect, test, type Locator } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Höher einsteigen (#244): Die Gruppe
 * steht auf Stufe 5, ein Spieler baut am Handy einen Ersatzmagier von 2024 gleich auf dieser Stufe.
 */

const PHONE = { width: 390, height: 844 };
const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';

/** Die ersten `n` freien Kästchen einer Auswahl ankreuzen. */
async function pick(group: Locator, n: number) {
  for (let i = 0; i < n; i++) {
    await group.locator('input[type=checkbox]:not(:checked):not(:disabled)').first().click();
    await expect(group.locator('input[type=checkbox]:checked:not(:disabled)')).toHaveCount(i + 1);
  }
}

test('Ersatzcharakter auf der Stufe der Gruppe', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Nachzügler', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: PHONE });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Mira' } });
  expect(join.ok()).toBe(true);
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const mira = snapshot.players.find((p) => p.name === 'Mira')!.id;
  await act({ type: 'edition.set', edition: '2024' }, (m) => m.type === 'upsert');
  const { id } = (
    await act(
      { type: 'character.create', name: 'Gefallen', templateId: 'dnd5e', ownerPlayerId: mira },
      isSheet,
    )
  ).item as { id: string };
  await act({ type: 'character.update', id, values: { class: 'Kämpfer 5' } }, isSheet);

  const page = await pCtx.newPage();
  const shot = async (name: string) => {
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
  };
  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: 'Charaktere' }).click();
  await page.getByRole('button', { name: '+ Neuer Charakter' }).click();
  await page.getByTestId('chargen-open').click();
  const wiz = page.getByTestId('chargen');
  const next = wiz.getByRole('button', { name: 'Weiter', exact: true });

  await wiz.getByRole('button', { name: 'Wie die Gruppe: Stufe 5' }).click();
  await expect(wiz.getByLabel('Stufe beim Einstieg')).toHaveValue('5');
  await wiz.getByText('Magier', { exact: true }).click();
  await shot('stufe');
  await next.click();
  await wiz.getByText('Krimineller', { exact: true }).click();
  const plus = (k: string) => wiz.getByRole('button', { name: `${k} +1` });
  await plus('IN').click();
  await plus('IN').click();
  await plus('KO').click();
  await next.click();
  await wiz.getByText('Ork', { exact: true }).click();
  await next.click();
  await next.click();
  await pick(wiz.getByTestId('chargen-class-skills'), 2);
  await pick(wiz.getByTestId('chargen-languages'), 2);
  await next.click();
  await next.click();
  await pick(wiz.getByTestId('chargen-cantrips'), 3);
  await pick(wiz.getByTestId('chargen-spells'), 6);
  await next.click();
  await next.click(); // Talente: Wachsam steht fest

  const levels = wiz.getByTestId('start-levels');
  await expect(levels.locator('.start-level-row')).toHaveCount(4);
  await pick(levels.getByTestId('levelup-new-spells'), 2);
  await shot('aufstiege');
  await levels.getByRole('button', { name: 'Weiter mit Stufe 3' }).click();
  await expect(levels.getByLabel('Unterklasse')).toContainText('Hervorrufer');
  await levels.getByRole('button', { name: 'Weiter mit Stufe 4' }).click();
  await levels.getByRole('radio', { name: 'Talent aus dem SRD' }).check();
  await levels.getByLabel('Talent', { exact: true }).selectOption({ label: 'Begabt' });
  // Angefangenes Talent: erst fertig wählen.
  await expect(next).toBeDisabled();
  await pick(levels.getByTestId('levelup-feat-skills'), 3);
  await shot('talent');
  await next.click();
  await expect(wiz.getByTestId('chargen-summary')).toContainText('Magier (Hervorrufer) 5');
  await expect(wiz.getByTestId('start-wealth')).toContainText('500 Gold');
  await expect(wiz.getByText(/Noch etwas wählbar auf Stufe 2, 3/)).toBeVisible();
  await shot('uebersicht');
  await wiz.getByRole('button', { name: 'Charakter erstellen' }).click();

  await expect(wiz).toHaveCount(0);
  await page.getByTestId('character').filter({ hasNotText: 'Gefallen' }).click();
  await expect(page.getByLabel('Klasse & Stufe')).toHaveValue('Magier (Hervorrufer) 5');

  ws.close();
  await pCtx.close();
  await gmCtx.close();
});
