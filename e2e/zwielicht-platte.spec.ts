import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL verbindet eine Druckplatte auf der
 * Karte mit einer Tür, stellt eine Erhöhung ein und baut eine Falle in eine Truhe; der Spieler
 * löst alles mit seiner Figur aus.
 */

type Region = { id: string; effect: string; top?: number; lever?: { id: string }[] };
type Loot = { state: string; trapped?: boolean };
type SceneState = { regions: Region[]; doors: { open: boolean }[]; loot: Loot[] };
type TokenState = { x: number; elevation?: number; conditions: string[] };
interface State {
  me: { playerId: string };
  scenes: Record<string, SceneState>;
  tokens: Record<string, TokenState>;
}
type Win = { __vtt: { getState(): State }; __vttMap: MapHelper };
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
type Msg = { type: string; kind?: string };

const state = (page: Page) =>
  page.evaluate(() => (window as unknown as Win).__vtt.getState()) as Promise<State>;

async function clickMap(page: Page, x: number, y: number) {
  const p = await page.evaluate(
    ([px, py]) => (window as unknown as Win).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
  await page.mouse.click(p.x, p.y);
}

test('Druckplatte, Erhöhung und Truhe mit Falle', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext();
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Auslöser', samples: false } })
  ).json()) as { adventure: { id: string; inviteToken: string } };
  const playerCtx = await browser.newContext();
  await playerCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const upsert = (m: Msg) => m.type === 'upsert';
  const isScene = (m: Msg) => m.type === 'upsert' && m.kind === 'scene';
  const scene = (await act({ type: 'scene.create', name: 'Torhaus' }, isScene)).item as {
    id: string;
    gridSize: number;
    mapWidth: number;
    mapHeight: number;
  };
  const sceneId = scene.id;
  await act({ type: 'scene.activate', id: sceneId }, upsert);
  const g = scene.gridSize;
  const middle = (px: number) => Math.round(px / 2 / g);
  /** Mitte des Felds (dx, dy), gezählt ab der Kartenmitte. */
  const mid = (dx: number, dy: number) => ({
    x: (middle(scene.mapWidth) + dx) * g + g / 2,
    y: (middle(scene.mapHeight) + dy) * g + g / 2,
  });
  const cell = (dx: number, dy: number) => {
    const { x, y } = mid(dx, dy);
    const h = g / 2;
    return [x - h, y - h, x + h, y - h, x + h, y + h, x - h, y + h];
  };
  const base = { visible: true, trap: null, targetId: null, soundId: null, volume: 1 };
  for (const [name, points] of [
    ['Platte', cell(0, 0)],
    ['Mauer', cell(-2, 0)],
  ] as const)
    await act(
      { type: 'region.save', sceneId, region: { ...base, name, points, effect: 'difficult' } },
      isScene,
    );
  const door = mid(3, 0);
  await act(
    { type: 'walls.update', sceneId, addDoor: [door.x, door.y - g, door.x, door.y + g] },
    isScene,
  );

  const gm = await ctx.newPage();
  const player = await playerCtx.newPage();
  for (const page of [gm, player]) {
    await page.goto(`/a/${adv.id}`);
    await page.waitForFunction(() => !!(window as unknown as Partial<Win>).__vttMap);
    await expect(page.locator('.scene-curtain')).toHaveCount(0);
  }
  const seen = async (page: Page) => (await state(page)).scenes[sceneId]!;
  const regionOf = async (effect: string) =>
    (await seen(gm)).regions.find((r) => r.effect === effect);

  // Druckplatte: Wirkung wählen, Tür auf der Karte antippen.
  await gm.getByRole('button', { name: 'Regionen' }).click();
  await gm.getByTestId('region-pick').selectOption({ label: 'Platte · Schwieriges Gelände' });
  await gm.getByTestId('region-effect').selectOption('plate');
  await gm.getByRole('button', { name: 'Auf der Karte verbinden' }).click();
  await clickMap(gm, door.x, door.y);
  await expect(gm.getByTestId('region-lever')).toContainText('Tür 1');
  await gm.screenshot({ path: 'test-results/platte-sl.png' });
  await gm.getByRole('button', { name: 'Fertig verbunden' }).click();
  // Handy: Beim Verbinden bleiben nur die Ziele stehen, sonst wäre die Karte verdeckt.
  const size = gm.viewportSize()!;
  await gm.setViewportSize({ width: 390, height: 844 });
  await gm.getByRole('button', { name: 'Auf der Karte verbinden' }).click();
  await expect(gm.getByTestId('region-effect')).toHaveCount(0);
  await expect(gm.getByTestId('region-lever')).toContainText('Tür 1');
  await gm.getByRole('button', { name: 'Fertig verbunden' }).click();
  await expect(gm.getByTestId('region-effect')).toBeVisible();
  await gm.setViewportSize(size);
  // Erhöhung: 6 m hoch (4 Felder).
  await gm.getByTestId('region-pick').selectOption({ label: 'Mauer · Schwieriges Gelände' });
  await gm.getByTestId('region-effect').selectOption('ledge');
  await gm.getByTestId('region-ledge-top').fill('6');
  await gm.getByTestId('region-ledge-top').blur();
  await expect.poll(async () => (await regionOf('ledge'))?.top).toBe(4);
  await gm.getByRole('button', { name: 'Regionen' }).click();
  // Truhe mit Falle, die Spieler schon kennen; unwürfelbarer Schaden sperrt das Speichern.
  await gm.getByRole('button', { name: 'Beute ablegen' }).click();
  const chest = mid(-4, 1);
  await clickMap(gm, chest.x, chest.y);
  const editor = gm.getByTestId('loot-panel');
  await editor.getByLabel('Für Spieler').selectOption('closed');
  await editor.getByLabel('Schloss knacken: SG').fill('1');
  await editor.getByTestId('loot-trap').click();
  const damage = editor.getByLabel('Schaden, z. B. 2W10');
  await damage.fill('viel');
  await damage.blur();
  await expect(editor.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  await damage.fill('1d4');
  await damage.blur();
  await editor.getByLabel('Spieler kennen die Falle').click();
  await gm.screenshot({ path: 'test-results/truhenfalle-sl.png' });
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(async () => (await seen(player)).loot[0]?.trapped).toBe(true);

  // Spieler: verborgene Platte unbekannt, erst der Schritt darauf öffnet die Tür und zeigt sie.
  expect((await seen(player)).regions.map((r) => r.effect)).toEqual(['ledge']);
  const { playerId } = (await state(player)).me;
  const hero = (
    await act(
      {
        ...{ type: 'token.create', sceneId, name: 'Alrik', assetId: null, color: '#3366aa' },
        ...{ ...mid(-2, 0), size: 1, hidden: false, ownerPlayerId: playerId },
      },
      (m: Msg) => m.type === 'upsert' && m.kind === 'token',
    )
  ).item as { id: string };
  await act({ type: 'token.elevate', id: hero.id, elevation: 4 }, upsert);
  await act({ type: 'token.move', id: hero.id, ...mid(0, 0) }, upsert);
  const token = async () => (await state(player)).tokens[hero.id]!;
  await expect.poll(async () => (await token()).conditions).toEqual(['prone']);
  expect((await token()).elevation ?? 0).toBe(0);
  await expect.poll(async () => (await seen(player)).doors[0]!.open).toBe(true);
  const plate = (await seen(player)).regions.find((r) => r.effect === 'plate');
  expect(plate).toBeDefined();
  expect(plate).not.toHaveProperty('lever');
  await expect(player.getByText(/Druckplatte ausgelöst/).first()).toBeVisible();
  await player.screenshot({ path: 'test-results/platte-spieler.png' });

  // Truhe knacken löst die Falle aus.
  await act({ type: 'token.move', id: hero.id, ...mid(-4, 0) }, upsert);
  const panel = player.getByTestId('loot-panel');
  await expect(async () => {
    if (!(await panel.isVisible())) await clickMap(player, chest.x, chest.y);
    await expect(panel).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await expect(panel.getByTestId('loot-trapped')).toBeVisible();
  await expect(panel.getByTestId('loot-disarm')).toBeVisible();
  await player.screenshot({ path: 'test-results/truhenfalle-spieler.png' });
  await panel.getByTestId('loot-pick').click();
  await expect.poll(async () => (await seen(player)).loot[0]!.state).toBe('open');
  await expect(player.getByText(/Falle ausgelöst/).first()).toBeVisible();

  ws.close();
  await playerCtx.close();
  await ctx.close();
});
