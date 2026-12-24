import { expect, test } from './test';
import type { Page } from '@playwright/test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Tisch-Bildschirm (#207): Ein Zuschauer-Gerät liegt als Karte auf dem Tisch. Die SL steuert
 * Ausschnitt und Drehung, das Gerät ist gesperrt und kennt seine echte Größe.
 */

type MapApi = {
  worldToPage(x: number, y: number): { x: number; y: number };
  tokenAtPage(x: number, y: number): string | null;
};
const onPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapApi }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
const tokenAt = async (page: Page, x: number, y: number) => {
  const p = await onPage(page, x, y);
  return page.evaluate(
    (at) => (window as unknown as { __vttMap: MapApi }).__vttMap.tokenAtPage(at.x, at.y),
    p,
  );
};
/** Länge eines Feldes (50 Kartenpixel) auf dem Bildschirm; beide Punkte im selben Augenblick gemessen. */
const fieldPx = (page: Page) =>
  page.evaluate(() => {
    const map = (window as unknown as { __vttMap: MapApi }).__vttMap;
    const [a, b] = [map.worldToPage(0, 0), map.worldToPage(50, 0)];
    return Math.hypot(b.x - a.x, b.y - a.y);
  });

const LOOK = { assetId: null, color: '#7a5cff', size: 1, hidden: false };

test('Tisch-Bildschirm: Ausschnitt, Drehung, echte Größe, Miniaturen', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Am Tisch', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const tvCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await tvCtx.request.post(`/api/join/${adv.inviteToken}`, {
    data: { name: 'Fernseher', spectator: true },
  });
  const { ws, act, snapshot } = await gmSocket(gmCtx, baseURL!, adv.id);
  const made = await act(
    { type: 'scene.create', name: 'Halle' },
    (m) => m.type === 'upsert' && m.kind === 'scene',
  );
  const scene = (made as unknown as { item: { id: string; gridSize: number } }).item;
  await act(
    { type: 'scene.update', id: scene.id, gridSize: 50 },
    (m) => m.type === 'upsert' && m.kind === 'scene',
  );
  const token = async (name: string, x: number, y: number, ownerPlayerId: string | null) => {
    const res = await act(
      { type: 'token.create', sceneId: scene.id, ...LOOK, name, x, y, ownerPlayerId },
      (m) => m.type === 'upsert' && m.kind === 'token',
    );
    return (res as unknown as { item: { id: string } }).item.id;
  };
  const alexId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const hero = await token('Ada', 425, 325, alexId);
  const wolf = await token('Wolf', 525, 325, null);

  const tv = await tvCtx.newPage();
  await tv.goto(`/a/${adv.id}`);
  await tv.getByRole('button', { name: 'Tisch-Bildschirm' }).click();
  await tv.getByRole('button', { name: 'Einschalten' }).click();
  // Nur die Karte bleibt übrig, über die ganze Fläche.
  await expect(tv.getByRole('banner')).toHaveCount(0);
  await expect(tv.getByRole('tablist')).toHaveCount(0);
  await expect
    .poll(async () => (await tv.locator('[data-testid=map] canvas').boundingBox())!.height)
    .toBe(720);
  await expect.poll(() => tokenAt(tv, 425, 325)).toBe(hero);

  // SL klickt auf die Karte: Diese Stelle steht am Tisch in der Mitte.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('button', { name: 'Tisch-Bildschirm' }).click();
  const tools = gm.getByRole('group', { name: 'Tisch-Bildschirm' });
  await expect(tools).toContainText('Rahmen ziehen');
  const whole = await fieldPx(tv);
  await tools.getByRole('button', { name: 'Tisch-Bildschirm: näher' }).click();
  // Erst messen, wenn der Zoom am Tisch angekommen ist.
  await expect.poll(() => fieldPx(tv)).toBeGreaterThan(whole + 1);
  const before = await fieldPx(tv);
  const mid = await gm.evaluate(() => {
    const s = (
      window as unknown as {
        __vtt: {
          getState(): {
            scenes: Record<string, { id: string; mapWidth: number; mapHeight: number }>;
          };
        };
      }
    ).__vtt.getState();
    const only = Object.values(s.scenes)[0]!;
    return { x: only.mapWidth / 2, y: only.mapHeight / 2 };
  });
  const grab = await onPage(gm, mid.x, mid.y);
  const drop = await onPage(gm, mid.x + 100, mid.y + 50);
  await gm.mouse.move(grab.x, grab.y);
  await gm.mouse.down();
  await gm.mouse.move(drop.x, drop.y, { steps: 4 });
  await gm.mouse.up();
  await expect
    .poll(async () => {
      const p = await onPage(tv, mid.x + 100, mid.y + 50);
      return Math.hypot(p.x - 640, p.y - 360);
    })
    .toBeLessThan(5);

  // Gesperrt: Rad und Ziehen am Gerät ändern nichts.
  await tv.mouse.move(400, 300);
  await tv.mouse.wheel(0, -400);
  await tv.mouse.down();
  await tv.mouse.move(600, 400, { steps: 3 });
  await tv.mouse.up();
  const still = await onPage(tv, mid.x + 100, mid.y + 50);
  expect(Math.hypot(still.x - 640, still.y - 360)).toBeLessThan(5);

  // Drehen: Kartenoben zeigt am Tisch nach rechts.
  await tools.getByRole('button', { name: 'Drehen (0°)' }).click();
  await expect
    .poll(async () => (await onPage(tv, mid.x + 100, mid.y)).x)
    .toBeGreaterThan(640 + before / 2);

  // Miniaturen: erst nur die Figur des Spielers weg, dann alle; bei der SL bleiben sie.
  await tools.getByRole('button', { name: 'Ganze Karte' }).click();
  await tools.getByLabel('Weglassen').selectOption('players');
  await expect.poll(() => tokenAt(tv, 425, 325)).toBeNull();
  expect(await tokenAt(tv, 525, 325)).toBe(wolf);
  await tools.getByLabel('Weglassen').selectOption('all');
  await expect.poll(() => tokenAt(tv, 525, 325)).toBeNull();
  expect(await tokenAt(gm, 425, 325)).toBe(hero);

  // Echte Größe: Balken mit dem Lineal gemessen, ein Feld wird 2,5 cm groß.
  await tv.getByRole('button', { name: 'Tisch-Bildschirm einrichten' }).click();
  await tv.getByLabel('Felder in echter Größe').check();
  const bar = (await tv.getByTestId('table-ruler').boundingBox())!.width;
  await tv.getByLabel('Länge des Balkens (cm)').fill('35');
  await tv.getByLabel('Länge des Balkens (cm)').blur();
  await tv.keyboard.press('Escape');
  await expect.poll(() => fieldPx(tv)).toBeCloseTo((bar / 35) * 2.5, 1);
  await expect(tools).toContainText('Der Zoom steht am Gerät fest');

  // Neu geladen ist es wieder Tisch-Bildschirm in derselben Größe.
  await tv.reload();
  await expect.poll(() => fieldPx(tv).catch(() => 0)).toBeCloseTo((bar / 35) * 2.5, 1);
  await expect(tv.getByRole('tablist')).toHaveCount(0);

  // Gruppe sitzt an der oberen Kante: Uhr und Gesprächsbild stehen für sie richtig herum.
  await act(
    { type: 'clock.create', name: 'Flut', segments: 4, visible: true, playersCanEdit: false },
    (m) => m.type === 'upsert' && m.kind === 'clock',
  );
  const clock = tv.getByTestId('clock');
  await expect(clock).toBeVisible();
  expect((await clock.boundingBox())!.x).toBeLessThan(200);
  await tv.getByRole('button', { name: 'Tisch-Bildschirm einrichten' }).click();
  await tv.getByLabel('Lesbar von').selectOption({ label: 'oberer Kante' });
  await tv.keyboard.press('Escape');
  const box = (await clock.boundingBox())!;
  expect(box.x + box.width).toBeGreaterThan(1280 - 40);
  expect(box.y + box.height).toBeGreaterThan(720 - 40);
  await act(
    { type: 'chat.send', text: 'Wer da?', as: wolf, big: true },
    (m) => m.type === 'message',
  );
  const talk = tv.getByTestId('talk');
  await expect(talk).toContainText('Wer da?');
  expect((await talk.boundingBox())!.y).toBeLessThan(300);
  // Linke Kante: Die Leiste läuft senkrecht, das Bild bleibt im Schirm.
  await tv.getByRole('button', { name: 'Tisch-Bildschirm einrichten' }).click();
  await tv.getByLabel('Lesbar von').selectOption({ label: 'linker Kante' });
  await tv.keyboard.press('Escape');
  const side = (await clock.boundingBox())!;
  expect(side.x + side.width).toBeGreaterThan(1280 - 40);
  expect(side.y).toBeLessThan(40);
  expect(side.height).toBeGreaterThan(side.width);

  // Beenden: normale Zuschaueransicht, ungedreht.
  await tv.getByRole('button', { name: 'Tisch-Bildschirm einrichten' }).click();
  await tv.getByRole('button', { name: 'Beenden' }).click();
  await expect(tv.getByTestId('spectator-badge')).toBeVisible();
  const [left, right] = [await onPage(tv, 0, 0), await onPage(tv, 50, 0)];
  expect(right.y).toBeCloseTo(left.y, 1);
  await expect(tools).toContainText('kein Tisch-Bildschirm an');
  ws.close();
});
