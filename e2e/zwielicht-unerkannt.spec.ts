import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Unerkannte Gegenstände (#190): Die SL
 * verdeckt am Bogen, der Spieler sieht am Handy nur den Decknamen und erkennt per Ritual.
 */

const PHONE = { width: 390, height: 844 };
const WAND = 'Zauberstab der Feuerbälle';
const COVER = 'Rußiger Stab';
const base = { qty: 1, note: '', roll: '', uses: null, usesMax: null };
const ITEMS = [
  {
    ...base,
    kind: 'item',
    name: WAND,
    note: 'Zauberstab, selten',
    roll: '8d6',
    uses: 7,
    usesMax: 7,
  },
  { ...base, kind: 'ability', name: 'Identifizieren', level: 1 },
];

test('Gegenstand verdecken und als Ritual erkennen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Unerkannt', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const alexCtx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true });
  await alexCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const isSheet = (m: { type: string; kind?: unknown }) =>
    m.type === 'upsert' && m.kind === 'character';
  const made = await act(
    {
      type: 'character.create',
      name: 'Ada',
      templateId: 'dnd5e',
      ownerPlayerId: snapshot.players.find((p) => p.name === 'Alex')!.id,
    },
    isSheet,
  );
  const id = (made.item as { id: string }).id;
  await act({ type: 'character.update', id, items: ITEMS }, isSheet);

  const openSheet = async (ctx: typeof gmCtx) => {
    const page = await ctx.newPage();
    await page.goto(`/a/${adv.id}`);
    await page.getByRole('tab', { name: 'Charaktere' }).click();
    await page.getByTestId('character').filter({ hasText: 'Ada' }).click();
    return { page, sheet: page.getByRole('dialog', { name: 'Ada' }).getByTestId('items-item') };
  };
  const gm = await openSheet(gmCtx);
  await gm.sheet.getByRole('button', { name: `Verdecken: ${WAND}` }).click();
  await expect(gm.sheet.getByLabel('Deckname')).toHaveValue('Unbekannter Zauberstab');
  await gm.sheet.getByLabel('Deckname').fill(COVER);
  await gm.sheet.getByRole('button', { name: 'Verdecken', exact: true }).click();
  await expect(gm.sheet.getByTestId('unidentified')).toContainText(`Eigentlich: ${WAND}`);

  const alex = await openSheet(alexCtx);
  const name = alex.sheet.getByLabel('Eintrag', { exact: true });
  await expect(name).toHaveValue(COVER);
  await expect(name).toBeDisabled();
  await expect(alex.page.locator('body')).not.toContainText(WAND);
  const ritual = alex.sheet.getByRole('button', { name: `Als Ritual: ${COVER}` });
  await ritual.scrollIntoViewIfNeeded();
  await expect(ritual).toBeInViewport({ ratio: 1 });
  const body = alex.page.getByRole('dialog', { name: 'Ada' }).locator('.modal-body');
  expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  if (process.env['SHOT']) await alex.page.screenshot({ path: process.env['SHOT'] });
  await ritual.click();
  await expect(name).toHaveValue(WAND);
  await expect(name).toBeEnabled();
  await expect(alex.sheet.getByTestId('unidentified')).toHaveCount(0);
  ws.close();
});
