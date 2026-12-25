import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Aufstieg 2024, Rest (#238): Am Handy
 * wählt ein Barde Expertise, ein Druide sein Land und ein Hexenmeister die Zauber seines Buchs.
 */

const PHONE = { width: 390, height: 844 };

test('Expertise beim Aufstieg, Zirkelzauber des Landes, Buch der Schatten', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Aufstieg 2024', samples: false, edition: '2024' },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: PHONE });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Mira' } });
  expect(join.ok()).toBe(true);
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const ownerPlayerId = snapshot.players.find((p) => p.name === 'Mira')!.id;
  const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';
  const make = async (name: string, values: Record<string, string | number>) => {
    const made = await act(
      { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId },
      isSheet,
    );
    const { id } = made.item as { id: string };
    await act({ type: 'character.update', id, values }, isSheet);
  };
  await make('Bardin', { class: 'Barde 1', prof: 2, cha: 16, dex: 14, performance: 5, stealth: 4 });
  await make('Druidin', { class: 'Druide (Zirkel des Landes) 3', prof: 2, wis: 16 });
  await make('Hexerin', { class: 'Hexenmeister 1', features: 'Pakt des Buches', cha: 16 });

  const page = await pCtx.newPage();
  const shot = async (name: string) => {
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
  };
  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: 'Charaktere' }).click();
  const openSheet = (name: string) =>
    page.getByTestId('character').filter({ hasText: name }).click();
  const close = () => page.getByRole('button', { name: 'Schließen' }).first().click();

  await openSheet('Bardin');
  await page.getByRole('button', { name: /Stufenaufstieg/ }).click();
  const up = page.getByTestId('levelup');
  await up.getByTestId('levelup-expertise').getByText('Heimlichkeit').click();
  await expect(up.getByTestId('levelup-preview')).toContainText('Expertise: Heimlichkeit');
  await shot('expertise');
  await up.getByRole('button', { name: 'Aufsteigen' }).click();
  await expect(page.getByLabel('Klasse & Stufe')).toHaveValue('Barde 2');
  await expect(page.getByLabel('Heimlichkeit', { exact: true })).toHaveValue('6');
  await close();

  await openSheet('Druidin');
  const land = page.getByTestId('sheet-land');
  await land.getByRole('combobox').selectOption({ label: 'Polares Land' });
  await expect(land).toContainText('Nebelwolke');
  await land.getByRole('button', { name: 'Land wählen' }).click();
  // Bis zur nächsten langen Rast steht die Wahl fest.
  await expect(land.getByRole('combobox')).toBeDisabled();
  await land.scrollIntoViewIfNeeded();
  await shot('land');
  await close();

  await openSheet('Hexerin');
  const tome = page.getByTestId('sheet-tome');
  await tome.getByText('Buch neu schreiben').click();
  for (const name of ['Führung', 'Licht', 'Ausbessern'])
    await tome.getByTestId('tome-cantrips').getByText(name, { exact: true }).click();
  for (const name of ['Alarm', 'Identifizieren'])
    await tome.getByTestId('tome-rituals').getByText(name, { exact: true }).click();
  await shot('buch');
  await tome.getByRole('button', { name: /Ins Buch schreiben/ }).click();
  await expect(tome.locator('details')).toHaveCount(0);
  await expect(tome).toContainText('Identifizieren');
  await shot('buch-fertig');

  ws.close();
  await pCtx.close();
  await gmCtx.close();
});
