import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Gegenstände weitergeben (#143): am
 * Handy anbieten, der andere Spieler nimmt im Reiter Gruppe an, die Waffenwerte wandern mit.
 */

const PHONE = { width: 390, height: 844 };
const SWORD = {
  kind: 'item',
  name: 'Langschwert der ewigen Morgenröte',
  qty: 2,
  note: 'leuchtet',
  roll: '1d8',
  uses: null,
  usesMax: null,
  weapon: 'str',
};

test('Gegenstand anbieten, annehmen, Werte wandern mit', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Weitergeben', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const phone = () => browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true });
  const [alexCtx, beaCtx] = [await phone(), await phone()];
  await alexCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  await beaCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Bea' } });

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const pid = (name: string) => snapshot.players.find((p) => p.name === name)!.id;
  const isSheet = (m: { type: string; kind?: unknown }) =>
    m.type === 'upsert' && m.kind === 'character';
  const make = async (name: string, owner: string) => {
    const made = await act(
      { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
      isSheet,
    );
    return (made.item as { id: string }).id;
  };
  const ada = await make('Ada', pid('Alex'));
  await make('Bo', pid('Bea'));
  await act({ type: 'character.update', id: ada, items: [SWORD] }, isSheet);

  const alex = await alexCtx.newPage();
  await alex.goto(`/a/${adv.id}`);
  const bea = await beaCtx.newPage();
  await bea.goto(`/a/${adv.id}`);
  await expect(bea.getByRole('tab', { name: 'Gruppe' })).toBeVisible();

  await alex.getByRole('tab', { name: 'Charaktere' }).click();
  await alex.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const sheet = alex.getByRole('dialog', { name: 'Ada' });
  await sheet.getByRole('button', { name: `Weitergeben: ${SWORD.name}` }).click();
  await sheet.getByLabel('Weitergeben an').selectOption('Bo');
  await expect(sheet.getByRole('button', { name: 'Anbieten' })).toBeInViewport({ ratio: 1 });
  const overflow = () =>
    sheet.locator('.modal-body').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await sheet.getByRole('button', { name: 'Anbieten' }).click();
  await expect(sheet.getByTestId('item-offers')).toContainText('wartet auf Antwort');
  expect(await overflow()).toBeLessThanOrEqual(0);

  // Hinweis bei Bea führt in den Reiter Gruppe.
  await bea.getByTestId('alerts').getByRole('button').click();
  const offers = bea.getByTestId('item-offers');
  await expect(offers).toContainText(`Ada bietet Bo an: ${SWORD.name}`);
  const box = (await offers.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
  await offers.getByRole('button', { name: /^Annehmen/ }).click();
  await expect(offers).toHaveCount(0);

  await bea.getByRole('tab', { name: 'Charaktere' }).click();
  await bea.getByTestId('character').filter({ hasText: 'Bo' }).click();
  const got = bea.getByRole('dialog', { name: 'Bo' }).getByTestId('items-item');
  await expect(got.getByLabel('Eintrag', { exact: true })).toHaveValue(SWORD.name);
  await expect(got.locator('.sheet-weapon select').first()).toHaveValue('str');
  await expect(sheet.getByTestId('item-offers')).toHaveCount(0);
  await expect(sheet.getByLabel('Anzahl', { exact: true })).toHaveValue('1');
  ws.close();
});
