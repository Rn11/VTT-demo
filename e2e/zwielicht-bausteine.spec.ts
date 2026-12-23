import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';
import { overlapping } from './covered-tools';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL speichert zwei Figuren und eine
 * Region als Baustein, setzt ihn in eine zweite Szene, auch am Handy.
 */

type Tok = { id: string; name: string; sceneId: string; x: number; y: number };
type State = {
  tokens: Record<string, Tok>;
  prefabs: Record<string, { name: string }>;
  scenes: Record<
    string,
    { regions: unknown[]; walls: number[][]; doors: unknown[]; loot: unknown[] }
  >;
  prefabTurn: number;
  mapTool: string;
};
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, [x, y]: [number, number]) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<State>;

test('Baustein: Rahmen ziehen, speichern, in andere Szene setzen', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext();
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Bausteine', samples: false } })
  ).json()) as { adventure: { id: string } };
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const addScene = async (name: string) =>
    (
      await act(
        { type: 'scene.create', name },
        (m) => m.type === 'upsert' && (m.item as { name?: string }).name === name,
      )
    ).item as {
      id: string;
      gridSize: number;
    };
  const camp = await addScene('Lager');
  const tower = await addScene('Turm');
  const g = camp.gridSize;
  const at = (col: number, row: number): [number, number] => [(col + 0.5) * g, (row + 0.5) * g];
  for (const [name, col] of [
    ['Ork', 4],
    ['Troll', 6],
    ['Wolf', 14],
  ] as const) {
    const [x, y] = at(col, 4);
    await act(
      {
        type: 'token.create',
        sceneId: camp.id,
        name,
        assetId: null,
        color: '#aa3333',
        x,
        y,
        size: 1,
        hidden: false,
        ownerPlayerId: null,
      },
      (m) => m.type === 'upsert' && m.kind === 'token',
    );
  }
  await act(
    {
      type: 'region.save',
      sceneId: camp.id,
      region: {
        name: 'Glut',
        points: [4 * g, 5 * g, 7 * g, 5 * g, 7 * g, 6 * g, 4 * g, 6 * g],
        effect: 'difficult',
        visible: true,
        trap: null,
        targetId: null,
        soundId: null,
        volume: 1,
      },
    },
    (m) => m.type === 'upsert' && m.kind === 'scene',
  );
  // Wand über den Figuren (waagerecht), Tür an ihrem Ende, verborgene Truhe.
  for (const msg of [
    { type: 'walls.update', sceneId: camp.id, add: [4 * g, 4 * g, 7 * g, 4 * g] },
    { type: 'walls.update', sceneId: camp.id, addDoor: [7 * g, 4 * g, 7 * g, 5 * g] },
    {
      type: 'loot.save',
      sceneId: camp.id,
      pile: { x: at(5, 4)[0], y: at(5, 4)[1], title: 'Truhe', icon: 'chest', state: 'hidden' },
    },
  ])
    await act(
      msg.type === 'loot.save' ? { ...msg, pile: { ...msg.pile, coins: 5, items: [] } } : msg,
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );

  const gm = await ctx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect.poll(async () => Object.keys((await state(gm)).tokens).length).toBe(3);
  await gm.getByRole('tab', { name: 'Szene' }).click();

  await gm.getByRole('button', { name: '+ Neuer Baustein' }).click();
  const [a, b] = [await toPage(gm, at(3, 3)), await toPage(gm, at(9, 8))];
  await gm.mouse.move(a.x, a.y);
  await gm.mouse.down();
  await gm.mouse.move(b.x, b.y, { steps: 5 });
  await gm.mouse.up();
  const form = gm.getByTestId('prefab-form');
  await expect(form.getByLabel('Figuren (2)')).toBeChecked();
  await expect(form.getByLabel('Regionen (1)')).toBeChecked();
  for (const part of ['Wände (1)', 'Türen (1)', 'Beute (1)'])
    await expect(form.getByLabel(part)).toBeChecked();
  await form.getByLabel('Name des Bausteins').fill('Orklager');
  await form.getByRole('button', { name: 'Speichern' }).click();
  const row = gm.getByTestId('prefab');
  await expect(row).toContainText('Figuren (2) · Regionen (1) · Wände (1) · Türen (1) · Beute (1)');
  await expect(form).toHaveCount(0);

  // Andere Szene, Handybreite: Formular bricht um, Setzen per Tippen auf die Karte.
  await gm.getByRole('button', { name: 'Turm', exact: true }).click();
  await gm.setViewportSize({ width: 390, height: 844 });
  await expect(gm.locator('.scene-curtain')).toHaveCount(0);
  await row.getByRole('button', { name: 'Setzen' }).click();
  // Die Karte rückt am Handy von selbst ins Bild.
  await expect(gm.getByTestId('map')).toBeInViewport({ ratio: 0.9 });
  await expect(row.getByRole('button', { name: 'Abbrechen' })).toBeVisible();
  const box = (await row.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await row.scrollIntoViewIfNeeded();
  await gm.screenshot({ path: 'test-results/bausteine-handy.png' });
  await gm.getByTestId('map').scrollIntoViewIfNeeded();
  const map = (await gm.getByTestId('map').boundingBox())!;
  await gm.mouse.move(map.x + map.width * 0.6, map.y + map.height / 2);
  // Drehen mit Knopf (Handy) und Taste.
  const bar = gm.getByTestId('prefab-turn');
  await bar.getByRole('button', { name: 'Drehen' }).click();
  await expect(bar.getByRole('status')).toHaveText('90°');
  await gm.keyboard.press('r');
  await gm.keyboard.press('r');
  await expect(bar.getByRole('status')).toHaveText('270°');
  // Neben der Werkzeugleiste, nicht darunter.
  const rail = (await gm.locator('.map-rail').boundingBox())!;
  const turnBar = (await bar.boundingBox())!;
  expect(turnBar.x).toBeGreaterThanOrEqual(rail.x + rail.width);
  // Auch im Kampf, wenn die Werkzeugleiste breiter ist.
  const wolf = Object.values((await state(gm)).tokens).find((tok) => tok.name === 'Wolf')!;
  const isCombat = (m: { type: string }) => m.type === 'combat';
  await act(
    {
      type: 'combat.add',
      entries: [
        { name: 'Wolf', tokenId: wolf.id, characterId: null, hidden: false, initiative: 9 },
      ],
    },
    isCombat,
  );
  await act({ type: 'combat.start' }, isCombat);
  await expect(gm.locator('.initiative-bar')).toBeVisible();
  expect(await overlapping(gm, ['.map-rail', '.prefab-turn'])).toEqual([]);
  await act({ type: 'combat.end' }, isCombat);
  await expect(gm.locator('.initiative-bar')).toHaveCount(0);
  await gm.mouse.move(map.x + map.width * 0.6, map.y + map.height / 2);
  await gm.screenshot({ path: 'test-results/bausteine-handy-karte.png' });
  await gm.mouse.click(map.x + map.width * 0.6, map.y + map.height / 2);
  const placed = async () => {
    const s = await state(gm);
    return Object.values(s.tokens)
      .filter((tok) => tok.sceneId === tower.id)
      .map((tok) => tok.name)
      .sort();
  };
  await expect.poll(placed).toEqual(['Ork 2', 'Troll 2']);
  const s = await state(gm);
  expect(s.scenes[tower.id]!.regions).toHaveLength(1);
  expect(s.mapTool).toBe('pan');
  const { walls, doors, loot } = s.scenes[tower.id]!;
  expect([walls.length, doors.length, loot.length]).toEqual([1, 1, 1]);
  // Waagerechte Wand steht nach 270 Grad senkrecht.
  expect(walls[0]![0]).toBe(walls[0]![2]);
  // Figuren stehen auf Feldmitten.
  for (const tok of Object.values(s.tokens).filter((x) => x.sceneId === tower.id))
    expect((tok.x - g / 2) % g).toBe(0);

  // In ein anderes Abenteuer übernehmen.
  const { adventure: next } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Zweites', samples: false } })
  ).json()) as { adventure: { id: string } };
  await gm.goto(`/a/${next.id}`);
  await gm.getByRole('tab', { name: 'Szene' }).click();
  await gm.getByLabel('Name der Szene').fill('Gruft');
  await gm.getByRole('button', { name: '+ Neue Szene' }).click();
  await gm.getByTestId('prefab-library-open').click();
  await gm.getByRole('button', { name: 'Übernehmen: Orklager' }).click();
  await expect(gm.getByTestId('prefab').getByLabel('Name des Bausteins')).toHaveValue('Orklager');
  await gm.getByTestId('prefab-library').scrollIntoViewIfNeeded();
  await gm.screenshot({ path: 'test-results/bausteine-uebernehmen.png' });

  ws.close();
  await ctx.close();
});
