import { expect, test, type Locator } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Regelstand 2024 (#223): Ein Spieler
 * am Handy erstellt geführt eine Hochelfen-Magierin (Hintergrund mit Attributen und
 * Herkunftstalent) und steigt auf Stufe 4 mit einem Talent auf; ein Bogen von 2014 zeigt den Hinweis.
 */

const PHONE = { width: 390, height: 844 };
const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';

/** Die ersten `n` freien Kästchen einer Auswahl ankreuzen. */
async function pick(group: Locator, n: number) {
  for (let i = 0; i < n; i++) {
    const box = group.locator('input[type=checkbox]:not(:checked):not(:disabled)').first();
    await box.scrollIntoViewIfNeeded();
    await box.click();
    await expect(group.locator('input[type=checkbox]:checked:not(:disabled)')).toHaveCount(i + 1);
  }
}

test('Erstellung und Aufstieg 2024', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Akademie 2024', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: PHONE });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Mira' } });
  expect(join.ok()).toBe(true);
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const mira = snapshot.players.find((p) => p.name === 'Mira')!.id;
  // Bogen von 2014, bevor das Abenteuer umstellt.
  const { id } = (
    await act(
      { type: 'character.create', name: 'Veteran', templateId: 'dnd5e', ownerPlayerId: mira },
      isSheet,
    )
  ).item as { id: string };
  await act({ type: 'character.update', id, values: { class: 'Barde 5' } }, isSheet);
  await act({ type: 'edition.set', edition: '2024' }, (m) => m.type === 'upsert');

  const page = await pCtx.newPage();
  const shot = async (name: string) => {
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
  };
  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: 'Charaktere' }).click();
  await page.getByRole('button', { name: '+ Neuer Charakter' }).click();
  await page.getByTestId('chargen-open').click();
  const wiz = page.getByTestId('chargen');
  const next = wiz.getByRole('button', { name: 'Weiter' });

  await wiz.getByText('Magier', { exact: true }).click();
  await shot('klasse');
  await next.click();
  await wiz.getByText('Weiser', { exact: true }).click();
  await expect(next).toBeDisabled();
  const plus = (k: string) => wiz.getByRole('button', { name: `${k} +1` });
  await plus('IN').click();
  await plus('IN').click();
  await expect(plus('IN')).toBeDisabled();
  await plus('KO').click();
  await shot('hintergrund');
  await next.click();
  await wiz.getByText('Elf', { exact: true }).click();
  await wiz.getByText('Hochelf', { exact: true }).click();
  await shot('spezies');
  await next.click();
  await expect(wiz.getByTestId('chargen-final-int')).toContainText('17');
  await shot('attribute');
  await next.click();
  await wiz.getByLabel('Fertigkeit der Spezies').selectOption({ label: 'Wahrnehmung' });
  await pick(wiz.getByTestId('chargen-class-skills'), 2);
  await pick(wiz.getByTestId('chargen-languages'), 2);
  await shot('fertigkeiten');
  await next.click();
  await shot('ausruestung');
  await next.click();
  await pick(wiz.getByTestId('chargen-cantrips'), 3);
  await pick(wiz.getByTestId('chargen-spells'), 6);
  await next.click();
  await expect(next).toBeDisabled();
  await pick(wiz.getByTestId('chargen-background-feat-cantrips'), 2);
  await pick(wiz.getByTestId('chargen-background-feat-spell'), 1);
  await shot('talente');
  await next.click();
  await expect(wiz.getByTestId('chargen-summary')).toContainText('Elf (Hochelf)');
  await shot('uebersicht');
  await wiz.getByRole('button', { name: 'Charakter erstellen' }).click();

  await page.getByTestId('character').filter({ hasNotText: 'Veteran' }).click();
  await expect(page.getByLabel('Klasse & Stufe')).toHaveValue('Magier 1');
  await expect(page.getByTestId('edition-note')).toHaveCount(0);

  // Aufstieg: Unterklasse erst auf Stufe 3, Talent aus der Liste auf Stufe 4.
  const up = page.getByTestId('levelup');
  const levelUp = async (level: number) => {
    await up.getByRole('button', { name: 'Aufsteigen' }).click();
    await expect(page.getByLabel('Klasse & Stufe')).toHaveValue(new RegExp(` ${level}$`));
  };
  const open = () => page.getByRole('button', { name: /Stufenaufstieg/ }).click();
  await open();
  await expect(up.getByLabel('Unterklasse')).toHaveCount(0);
  await levelUp(2);
  await open();
  await expect(up.getByLabel('Unterklasse')).toContainText('Hervorrufer');
  await levelUp(3);
  await expect(page.getByLabel('Klasse & Stufe')).toHaveValue('Magier (Hervorrufer) 3');
  await open();
  await up.getByRole('radio', { name: 'Talent aus dem SRD' }).check();
  await up.getByLabel('Talent', { exact: true }).selectOption({ label: 'Begabt' });
  await expect(up.getByRole('button', { name: 'Aufsteigen' })).toBeDisabled();
  await pick(up.getByTestId('levelup-feat-skills'), 3);
  await shot('aufstieg');
  await levelUp(4);

  // Bogen von 2014: Hinweis, bis er bewusst nach 2024 geführt wird.
  await page.getByRole('button', { name: 'Schließen' }).first().click();
  await page.getByTestId('character').filter({ hasText: 'Veteran' }).click();
  const note = page.getByTestId('edition-note');
  await expect(note).toContainText('Regeln von 2014');
  await shot('hinweis');
  await note.getByRole('button', { name: 'Als Bogen von 2024 führen' }).click();
  await expect(note).toHaveCount(0);

  ws.close();
  await pCtx.close();
  await gmCtx.close();
});
