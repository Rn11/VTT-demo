import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';
import { coveredTools } from './covered-tools';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Handy (390 px): Die Kopfzeile bleibt
 * zwei Zeilen hoch, und im Kampf liegt kein Werkzeugknopf der SL unter der Kampfleiste.
 */

const PHONE = { width: 390, height: 844 };
const TABLET = { width: 768, height: 1024 };
const SHORT_WINDOW = { width: 1366, height: 650 };
/** Im Kampf reichte die einspaltige Leiste hier bis unter die Kampfleiste. */
const LAPTOP = { width: 1400, height: 850 };
const SMALL_PHONE = { width: 375, height: 667 };
/** Zwei Zeilen samt Rand; vorher waren es bei der SL vier (rund 200 px). */
const MAX_HEADER_HEIGHT = 100;
const PLAYERS = ['Mira', 'Tarek', 'Jonna'];

const headerHeight = async (page: Page) => (await page.locator('.topbar').boundingBox())!.height;

test('Kopfzeile bleibt auf dem Handy flach, Werkzeuge bleiben frei', async ({
  browser,
  baseURL,
}) => {
  // Arrange: drei Mitspieler, lange Namen, laufender Kampf.
  const phone = { viewport: PHONE, hasTouch: true, isMobile: true };
  const gmCtx = await browser.newContext(phone);
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', {
        data: { name: 'Das Geheimnis der versunkenen Glocke', samples: true },
      })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const contexts = await Promise.all(PLAYERS.map(() => browser.newContext(phone)));
  for (const [i, name] of PLAYERS.entries())
    await contexts[i]!.request.post(`/api/join/${adv.inviteToken}`, { data: { name } });
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const entries = ['Hauptmann', 'Räuber'].map((name, i) => ({
    name,
    tokenId: null,
    characterId: null,
    hidden: false,
    initiative: 20 - i,
  }));
  await act({ type: 'combat.add', entries }, (m) => m.type === 'combat');
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');
  // Belegte Makroleiste klappt auf; sie darf die Werkzeuge nicht verdecken.
  await act(
    {
      type: 'macro.set',
      slot: 0,
      macro: { kind: 'command', label: 'Angriff', text: '/r 1W20+5 Angriff' },
    },
    (m) => m.type === 'macros',
  );

  // Act + Assert: SL.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await expect(gm.locator('.presence li')).toHaveCount(PLAYERS.length + 1);
  await expect(gm.locator('.initiative-bar li.current')).toContainText('Hauptmann');
  await expect(gm.getByTestId('macro-slot').first()).toBeVisible();
  await gm.screenshot({ path: 'test-results/handykopf-sl.png' });
  expect(await headerHeight(gm)).toBeLessThanOrEqual(MAX_HEADER_HEIGHT);
  const header = gm.locator('.topbar');
  for (const name of ['Zur Übersicht', 'Spiel anhalten', 'Suche', 'Mehr'])
    await expect(header.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
  expect(await coveredTools(gm)).toEqual([]);

  // Andere Szene ansehen: Zeile wird länger, nicht höher.
  await act(
    { type: 'scene.create', name: 'Der überflutete Thronsaal' },
    (m) => m.type === 'upsert',
  );
  await gm.getByRole('tab', { name: 'Szene' }).click();
  await gm
    .locator('.scene-list')
    .getByRole('button', { name: /^Der überflutete Thronsaal/ })
    .click();
  await expect(header.locator('.badge.warn')).toContainText('Thronsaal');
  await gm.evaluate(() => window.scrollTo(0, 0));
  await gm.screenshot({ path: 'test-results/handykopf-szene.png' });
  expect(await headerHeight(gm)).toBeLessThanOrEqual(MAX_HEADER_HEIGHT);
  await expect(header.getByRole('button', { name: 'Spiel anhalten' })).toBeInViewport({ ratio: 1 });
  await header.getByRole('button', { name: 'Den Spielern zeigen' }).click();
  await expect(header.locator('.badge.warn')).toHaveCount(0);

  // Uhr stellen: Schritte brechen um und bleiben erreichbar.
  await header.locator('.game-time-now').click();
  await gm.screenshot({ path: 'test-results/handykopf-uhr.png' });
  for (const step of await header.locator('.game-time-actions button').all())
    await expect(step).toBeInViewport({ ratio: 1 });
  // Der Kalender öffnet aus der wischbaren Zeile heraus und wird von ihr nicht beschnitten.
  await header.getByRole('button', { name: 'Kalender' }).click();
  const calendar = gm.getByRole('dialog');
  await expect(calendar).toBeInViewport({ ratio: 1 });
  await gm.screenshot({ path: 'test-results/handykopf-kalender.png' });
  await gm.keyboard.press('Escape');
  await expect(calendar).toHaveCount(0);
  await header.locator('.game-time-now').click();

  // Werkzeugfeld passt neben die Leiste.
  await gm.locator('.map-rail').getByRole('button', { name: 'Nebel-Werkzeuge' }).click();
  await expect(gm.locator('.map-flyout')).toBeInViewport({ ratio: 1 });
  await gm.screenshot({ path: 'test-results/handykopf-nebel.png' });
  // Oberster Knopf des Felds liegt über der Kampfleiste, nicht darunter.
  await gm.locator('.map-flyout input[type="checkbox"]').first().click({ trial: true });
  await gm.locator('.map-rail').getByRole('button', { name: 'Nebel-Werkzeuge' }).click();
  // Reisen: beide Werkzeuge ganz im Feld, die obere Hälfte der Karte bleibt zum Antippen frei.
  await gm.locator('.map-rail').getByRole('button', { name: 'Reisen' }).click();
  const travel = gm.locator('.map-flyout');
  await expect(travel.getByText('Tempo, Marsch, Begegnungen')).toBeVisible();
  // Maßstab einmal umstellen, dann verschwindet der Hinweis.
  const scale = travel.getByRole('button', { name: /10 km/ });
  await scale.click();
  await expect(scale).toHaveCount(0);
  await travel.getByRole('button', { name: 'Gelände malen' }).click();
  await gm.screenshot({ path: 'test-results/handykopf-reisen.png' });
  const field = (await travel.boundingBox())!;
  const paint = (await travel.getByRole('button', { name: 'Gelände malen' }).boundingBox())!;
  expect(paint.x + paint.width).toBeLessThanOrEqual(field.x + field.width);
  const map = (await gm.locator('.map').boundingBox())!;
  expect(field.y).toBeGreaterThan(map.y + map.height * 0.4);
  await gm.locator('.map-rail').getByRole('button', { name: 'Reisen' }).click();

  // Kurzes Handy.
  await gm.setViewportSize(SMALL_PHONE);
  await gm.screenshot({ path: 'test-results/handykopf-klein.png' });
  expect(await coveredTools(gm)).toEqual([]);
  expect(await headerHeight(gm)).toBeLessThanOrEqual(MAX_HEADER_HEIGHT);
  await gm.locator('.map-rail').getByRole('button', { name: 'Nebel-Werkzeuge' }).click();
  await expect(gm.locator('.map-flyout')).toBeInViewport({ ratio: 1 });
  await gm.screenshot({ path: 'test-results/handykopf-klein-nebel.png' });
  await gm.locator('.map-rail').getByRole('button', { name: 'Nebel-Werkzeuge' }).click();

  // Spieler.
  const player = await contexts[0]!.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect(player.locator('.presence li')).toHaveCount(PLAYERS.length + 1);
  await player.screenshot({ path: 'test-results/handykopf-spieler.png' });
  expect(await headerHeight(player)).toBeLessThanOrEqual(MAX_HEADER_HEIGHT);
  expect(await coveredTools(player)).toEqual([]);

  // Tablet, kurzes Fenster und Laptop: alle Werkzeuge frei.
  for (const size of [TABLET, SHORT_WINDOW, LAPTOP]) {
    await gm.setViewportSize(size);
    await expect.poll(() => coveredTools(gm)).toEqual([]);
  }

  ws.close();
});
