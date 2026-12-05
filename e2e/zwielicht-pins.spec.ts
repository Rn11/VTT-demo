import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Kartennotizen: Die SL setzt
 * per Werkzeug eine verborgene Notiz; der Spieler sieht sie erst nach dem Aufdecken und kann
 * sie per Klick lesen.
 */

type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
type View = { scenes: Record<string, { pins?: { title: string; x: number; y: number }[] }> };
const view = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<View>;

test('Kartennotizen: SL setzt verborgene Notiz, deckt sie auf, Spieler liest sie', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Notizen', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    const s = await act(
      { type: 'scene.create', name: 'Halle' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  }
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const pins = async (page: Page) => (await view(page)).scenes[sceneId!]?.pins ?? [];

  // Werkzeug wählen, auf die Karte klicken, Titel und Text eintragen.
  await gm.getByRole('button', { name: 'Kartennotiz setzen' }).click();
  const at = await toPage(gm, 300, 300);
  await gm.mouse.click(at.x, at.y);
  const panel = gm.getByTestId('pin-panel');
  await panel.getByLabel('Titel').fill('Thronsaal');
  await panel.getByLabel(/Text/).fill('Ein staubiger Thron aus Knochen.');
  await panel.getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(async () => (await pins(gm)).map((p) => p.title)).toEqual(['Thronsaal']);
  expect(await pins(player)).toEqual([]);

  // Aufdecken: Notiz anklicken, Häkchen setzen.
  await gm.keyboard.press('Escape');
  const pin = (await pins(gm))[0]!;
  const head = await toPage(gm, pin.x, pin.y - 20);
  await gm.mouse.click(head.x, head.y);
  await panel.getByLabel('Für Spieler sichtbar').check();
  await panel.getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(async () => (await pins(player)).length).toBe(1);

  // Spieler klickt die Notiz an und liest den Text.
  const ph = await toPage(player, pin.x, pin.y - 20);
  await player.mouse.click(ph.x, ph.y);
  await expect(player.getByTestId('pin-panel')).toContainText('Ein staubiger Thron aus Knochen.');

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
