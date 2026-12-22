import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Als App auf dem Handy: Manifest,
 * Bildschirmsperre, Hinweise „Du bist am Zug“ und „Probe offen“, Browser-Meldung im Hintergrund.
 */

const PHONE = { width: 390, height: 844 };

type Probe = {
  vibrations: number;
  wakeLocks: number;
  shown: { title: string; tag: string }[];
  hidden: boolean;
};
declare global {
  interface Window {
    probe: Probe;
  }
}

/** Gerätefunktionen, die ein Testbrowser nicht hat, durch Zähler ersetzen. */
const fakeDevice = () => {
  const probe: Probe = { vibrations: 0, wakeLocks: 0, shown: [], hidden: false };
  window.probe = probe;
  Object.defineProperty(document, 'hidden', { get: () => probe.hidden });
  Object.defineProperty(navigator, 'vibrate', {
    value: () => {
      probe.vibrations++;
      return true;
    },
  });
  Object.defineProperty(navigator, 'wakeLock', {
    value: {
      request: () => {
        probe.wakeLocks++;
        const lock = {
          released: false,
          release: () => {
            lock.released = true;
            probe.wakeLocks--;
            return Promise.resolve();
          },
        };
        return Promise.resolve(lock);
      },
    },
  });
  let permission: NotificationPermission = 'default';
  Object.defineProperty(Notification, 'permission', { get: () => permission });
  Notification.requestPermission = () => Promise.resolve((permission = 'granted'));
  ServiceWorkerRegistration.prototype.showNotification = (title, options) => {
    probe.shown.push({ title, tag: options?.tag ?? '' });
    return Promise.resolve();
  };
};

const probe = (page: Page) => page.evaluate(() => window.probe);

test('Tisch als App: Bildschirm an, Hinweis auf Zug und Probe, Meldung im Hintergrund', async ({
  browser,
  baseURL,
}) => {
  // Arrange: Spieler mit eigenem Bogen am Handy.
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (await gmCtx.request.post('/api/adventures', { data: { name: 'Handy-App' } })).json()
  ).adventure as { id: string; inviteToken: string };
  const ctx = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true });
  await ctx.addInitScript(fakeDevice);
  await ctx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Mira' } });
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const created = (await act(
    {
      type: 'character.create',
      name: 'Mira die Kühne',
      templateId: 'dnd5e',
      ownerPlayerId: snapshot.players[0]!.id,
    },
    (m) => m.type === 'upsert' && m.kind === 'character',
  )) as unknown as { item: { id: string } };
  const heroId = created.item.id;
  const fighter = (name: string, characterId: string | null, initiative: number) => ({
    name,
    tokenId: null,
    characterId,
    hidden: false,
    initiative,
  });
  await act(
    { type: 'combat.add', entries: [fighter('Räuber', null, 20), fighter('Mira', heroId, 10)] },
    (m) => m.type === 'combat',
  );

  const page = await ctx.newPage();
  await page.goto(`/a/${adv.id}`);
  await expect(page.locator('.presence li').first()).toBeVisible();

  // Installierbar: Manifest mit vorhandenen Bildern.
  const manifest = await ctx.request.get('/manifest.webmanifest');
  expect(manifest.headers()['content-type']).toContain('application/manifest+json');
  const { icons } = (await manifest.json()) as { icons: { src: string }[] };
  for (const src of [...icons.map((i) => i.src), '/apple-touch-icon.png', '/badge-96.png'])
    expect((await ctx.request.get(src)).headers()['content-type']).toBe('image/png');

  // Menü: passt aufs Handy, Bildschirm bleibt von Anfang an, Meldungen einschalten.
  await expect.poll(async () => (await probe(page)).wakeLocks).toBe(1);
  await page.locator('.topbar').getByRole('button', { name: 'Mehr' }).click();
  const menu = page.locator('.more-panel');
  await expect(menu).toBeInViewport({ ratio: 1 });
  await menu.getByLabel('Bildschirm bleibt an').uncheck();
  await expect.poll(async () => (await probe(page)).wakeLocks).toBe(0);
  await menu.getByLabel('Browser-Meldung, wenn ich dran bin').click();
  await expect(menu.getByLabel('Browser-Meldung, wenn ich dran bin')).toBeChecked();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.screenshot({ path: 'test-results/handyapp-menue.png' });
  await page.keyboard.press('Escape');

  // Act + Assert: fremder Zug bleibt still, der eigene meldet sich.
  const alerts = page.getByTestId('alerts');
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');
  await expect(page.locator('.initiative-bar li.current')).toContainText('Räuber');
  await expect(alerts.getByRole('button')).toHaveCount(0);
  expect((await probe(page)).vibrations).toBe(0);
  await act({ type: 'combat.next' }, (m) => m.type === 'combat');
  await expect(alerts.getByRole('button')).toHaveText(/Du bist am Zug/);
  await expect(alerts.getByRole('button')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: 'test-results/handyapp-zug.png' });
  expect(await probe(page)).toMatchObject({ vibrations: 1, shown: [] });
  // Zug vorbei: Hinweis verschwindet von selbst.
  await act({ type: 'combat.next' }, (m) => m.type === 'combat');
  await expect(alerts.getByRole('button')).toHaveCount(0);

  // Im Hintergrund kommt zusätzlich die Browser-Meldung; Tippen auf den Hinweis führt zum Würfel.
  await page.evaluate(() => {
    window.probe.hidden = true;
  });
  await act(
    { type: 'check.request', field: 'perception', characterIds: [heroId], dc: 12 },
    (m) => m.type === 'message' || m.type === 'error',
  );
  await expect(alerts.getByRole('button')).toHaveText(/Probe offen/);
  const { shown } = await probe(page);
  expect(shown).toHaveLength(1);
  expect(shown[0]!.title).toContain('Probe offen');
  await page.evaluate(() => {
    window.probe.hidden = false;
  });
  await page.getByRole('tab', { name: 'Handouts' }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await alerts.getByRole('button').click();
  await expect(page.getByTestId('check-roll')).toBeInViewport();
  await page.screenshot({ path: 'test-results/handyapp-probe.png' });

  ws.close();
});
