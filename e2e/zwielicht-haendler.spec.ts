import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Händler (#149): Die SL legt einen
 * Laden mit fertigem Sortiment an und öffnet ihn, ein Spieler kauft und verkauft am Handy.
 */

const PHONE = { width: 390, height: 844 };

test('Laden anlegen, öffnen, kaufen und verkaufen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Markttag', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const alexCtx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true });
  await alexCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const isSheet = (m: { type: string; kind?: unknown }) =>
    m.type === 'upsert' && m.kind === 'character';
  const owner = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const made = await act(
    { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: owner },
    isSheet,
  );
  const ada = (made.item as { id: string }).id;
  await act({ type: 'character.update', id: ada, values: { gold: 40 } }, isSheet);
  ws.close();

  const alex = await alexCtx.newPage();
  await alex.goto(`/a/${adv.id}`);
  await alex.getByRole('tab', { name: 'Gruppe' }).click();
  await expect(alex.getByTestId('party-coins')).toBeVisible();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Gruppe' }).click();
  await gm.getByLabel('Name des Ladens').fill('Krämer Knut');
  await gm.getByLabel('Sortiment').selectOption('Krämer (D&D)');
  await gm.getByRole('button', { name: 'Laden anlegen' }).click();
  await gm.getByRole('button', { name: 'Krämer Knut: Verwalten' }).click();
  const shop = gm.getByRole('dialog', { name: 'Krämer Knut' });
  await expect(shop.getByTestId('shop-ware')).toHaveCount(8);

  // Ware aus dem Kompendium samt Listenpreis, begrenzter Bestand, Aufschlag.
  await shop.getByLabel('Aus dem Kompendium').fill('Schild');
  await shop.getByRole('button', { name: 'Hinzufügen: Schild', exact: true }).click();
  const stock = shop.getByLabel('Schild: Bestand');
  await stock.fill('1');
  await stock.press('Tab');
  await expect(shop.getByLabel('Schild: Preis')).toHaveValue('10');
  const markup = shop.getByLabel('Verkaufspreis in %');
  await markup.fill('120');
  await markup.press('Tab');
  await expect(alex.getByTestId('shop')).toHaveCount(0);
  await shop.getByLabel('Für Spieler geöffnet').click();

  await alex.getByRole('button', { name: 'Krämer Knut: Betreten' }).click();
  const visit = alex.getByRole('dialog', { name: 'Krämer Knut' });
  await expect(visit.getByTestId('shop-purse')).toContainText('40');
  await visit.getByRole('button', { name: 'Schild: Kaufen für 12' }).click();
  await expect(visit.getByTestId('shop-purse')).toContainText('28');
  await expect(visit.getByTestId('shop-ware').filter({ hasText: 'Schild' })).toContainText(
    'ausverkauft',
  );
  const overflow = () =>
    visit.locator('.modal-body').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  // Billiges im Bündel: 20 Fackeln kosten zusammen eine Münze.
  await visit.getByLabel('Fackel: Anzahl').fill('20');
  await visit.getByRole('button', { name: 'Fackel: Kaufen für 1', exact: true }).click();
  await expect(visit.getByTestId('shop-purse')).toContainText('27');

  await visit.getByRole('button', { name: 'Verkaufen', exact: true }).click();
  await visit.getByRole('button', { name: 'Schild: Verkaufen für 5' }).click();
  await expect(visit.getByTestId('shop-purse')).toContainText('32');
  expect(await overflow()).toBeLessThanOrEqual(0);
  await expect(stock).toHaveValue('1');

  // Haken folgt dem Server: click statt uncheck. Schließt der Laden, verschwindet er bei den Spielern.
  await shop.getByLabel('Für Spieler geöffnet').click();
  await expect(visit).toHaveCount(0);
});
