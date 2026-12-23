import { newRegionInput } from '@vtt/shared';
import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Funde aus dem Probeabend: Figur aus der offenen Tür ziehen, mit der Gruppe die Szene wechseln
 * (eigene Figur steht richtig, SL bekommt einen Hinweis), Begegnung nimmt die Helden mit,
 * Protokoll am Laptop, Hinweis bei abgerissener Verbindung.
 */

type Point = { x: number; y: number };
type MapHelper = {
  worldToPage(x: number, y: number): Point;
  tokens: Map<string, { root: Point }>;
};
type Table = {
  viewSceneId: string;
  me: { playerId: string };
  tokens: Record<string, Point & { id: string; name: string; sceneId: string }>;
  scenes: Record<string, { doors: { open: boolean }[] }>;
  combat: { active: boolean; combatants: { name: string; initiative: number | null }[] };
  setStatus(s: 'online' | 'offline'): void;
};
type Win = { __vttMap: MapHelper; __vtt: { getState(): Table } };

const CELL = 70;
const HERO = { x: 5.5 * CELL, y: 5.5 * CELL };
const DOOR_X = HERO.x + CELL;
const EXIT = { x: 12 * CELL, y: 4 * CELL };
const LAPTOP = { width: 1366, height: 768 };

const toPage = (page: Page, p: Point) =>
  page.evaluate(({ x, y }) => (window as unknown as Win).__vttMap.worldToPage(x, y), p);
const table = (page: Page) =>
  page.evaluate(() => {
    const { viewSceneId, me, tokens, scenes, combat } = (window as unknown as Win).__vtt.getState();
    return { viewSceneId, me, tokens: Object.values(tokens), scenes, combat };
  });
const square = ({ x, y }: Point) => [
  x,
  y,
  x + 2 * CELL,
  y,
  x + 2 * CELL,
  y + 3 * CELL,
  x,
  y + 3 * CELL,
];

test('Probeabend: offene Tür, Szenenwechsel der Gruppe, Begegnung mit Helden', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ viewport: LAPTOP });
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Probeabend', samples: false } })
  ).json()) as { adventure: { id: string; inviteToken: string } };
  const build = async (name: string) => {
    const layout = {
      v: 1,
      w: 16,
      h: 12,
      tiles: 'f'.repeat(16 * 12),
      doors: [],
      props: [],
      seed: 1,
    };
    const res = await ctx.request.post(`/api/adventures/${adv.id}/maps`, {
      data: { name, layout },
    });
    return ((await res.json()) as { sceneId: string }).sceneId;
  };
  const hall = await build('Halle');
  const cellar = await build('Keller');
  const playerCtx = await browser.newContext({ viewport: LAPTOP });
  await playerCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const scene = (m: Msg) => m.type === 'upsert' && m.kind === 'scene';
  await act({ type: 'scene.activate', id: hall }, (m) => m.type === 'upsert');
  const region = async (sceneId: string, points: number[], over: object) => {
    const m = await act(
      { type: 'region.save', sceneId, region: { ...newRegionInput(points, 'R'), ...over } },
      scene,
    );
    return (m.item as { regions: { id: string }[] }).regions.at(-1)!.id;
  };
  const arrival = await region(cellar, square({ x: 3 * CELL, y: 3 * CELL }), {});
  await region(hall, square(EXIT), { effect: 'teleport', targetId: arrival, group: true });
  for (const x of [DOOR_X, HERO.x - CELL / 2])
    await act(
      {
        type: 'walls.update',
        sceneId: hall,
        addDoor: [x, HERO.y - CELL / 2, x, HERO.y + CELL / 2],
      },
      scene,
    );

  const gm = await ctx.newPage();
  const player = await playerCtx.newPage();
  for (const page of [gm, player]) {
    await page.goto(`/a/${adv.id}`);
    await page.waitForFunction(() => !!(window as unknown as Partial<Win>).__vttMap);
    await expect(page.locator('.scene-curtain')).toHaveCount(0);
  }
  await act(
    {
      type: 'token.create',
      sceneId: hall,
      name: 'Alrik',
      assetId: null,
      color: '#3366aa',
      ...HERO,
      size: 1,
      hidden: false,
      ownerPlayerId: (await table(player)).me.playerId,
    },
    (m) => m.type === 'upsert' && m.kind === 'token',
  );
  const hero = async (page: Page) => (await table(page)).tokens.find((t) => t.name === 'Alrik')!;
  await expect.poll(async () => !!(await hero(player))).toBe(true);
  const drag = async (from: Point, to: Point) => {
    const [a, b] = [await toPage(player, from), await toPage(player, to)];
    await player.mouse.move(a.x, a.y);
    await player.mouse.down();
    await player.mouse.move(b.x, b.y, { steps: 6 });
    await player.mouse.up();
  };

  // Tür öffnen, hineinstellen, wieder herausziehen: Sie bleibt offen.
  const door = async (i = 0) => (await table(player)).scenes[hall]!.doors[i]!;
  // Tür auf der Feldkante neben der Figur: Ihr Griff bleibt bedienbar.
  const beside = await toPage(player, { x: HERO.x - CELL / 2, y: HERO.y });
  await player.mouse.click(beside.x, beside.y);
  await expect.poll(async () => (await door(1)).open).toBe(true);
  const handle = await toPage(player, { x: DOOR_X, y: HERO.y });
  await player.mouse.click(handle.x, handle.y);
  await expect.poll(async () => (await door()).open).toBe(true);
  const { id } = await hero(player);
  await act(
    { type: 'token.move', id, x: DOOR_X, y: HERO.y },
    (m) => m.type === 'upsert' || m.type === 'tokenMove' || m.type === 'token.moved',
  );
  await expect
    .poll(async () =>
      player.evaluate(
        (tokenId) => (window as unknown as Win).__vttMap.tokens.get(tokenId)?.root.x,
        id,
      ),
    )
    .toBeCloseTo(DOOR_X, 0);
  await drag({ x: DOOR_X, y: HERO.y }, { x: 9.5 * CELL, y: HERO.y });
  await expect.poll(async () => (await hero(player)).x).toBeGreaterThan(9 * CELL);
  expect((await door()).open).toBe(true);

  // Durch den Übergang: Die eigene Figur steht sofort dort, wo der Server sie hinstellt.
  await drag({ x: 9.5 * CELL, y: HERO.y }, { x: 13 * CELL, y: HERO.y });
  await expect.poll(async () => (await hero(player)).sceneId).toBe(cellar);
  const at = await hero(player);
  await expect
    .poll(() =>
      player.evaluate((tokenId) => {
        const view = (window as unknown as Win).__vttMap.tokens.get(tokenId);
        return view && { x: Math.round(view.root.x), y: Math.round(view.root.y) };
      }, id),
    )
    .toEqual({ x: Math.round(at.x), y: Math.round(at.y) });
  // Beim Einpassen liegt sie nicht unter der Werkzeugleiste.
  const shown = await toPage(player, at);
  const rail = (await player.locator('.map-rail').boundingBox())!;
  expect(shown.x > rail.x + rail.width || shown.y < rail.y).toBe(true);
  await player.screenshot({ path: 'test-results/probeabend-spieler.png' });

  // SL: anklickbarer Hinweis führt hinterher.
  expect((await table(gm)).viewSceneId).toBe(hall);
  await gm.getByRole('button', { name: /Die Gruppe ist jetzt in „Keller“/ }).click();
  await expect.poll(async () => (await table(gm)).viewSceneId).toBe(cellar);

  // Begegnung beginnt mit den Helden; jeder hat Initiative.
  const enc = await act(
    {
      type: 'encounter.create',
      sceneId: cellar,
      name: 'Hinterhalt',
      groups: [
        {
          entryId: 'srd-m-goblin',
          count: 1,
          x: 10 * CELL,
          y: 8 * CELL,
          formation: 'line',
          hidden: false,
          assetId: null,
        },
      ],
    },
    (m) => m.type === 'upsert' && m.kind === 'encounter',
  );
  await act(
    { type: 'encounter.start', id: (enc.item as { id: string }).id },
    (m) => m.type === 'combat' && (m.state as Table['combat']).active,
  );
  await expect
    .poll(async () => (await table(player)).combat.combatants.map((c) => c.name).toSorted())
    .toEqual(['Alrik', 'Goblin']);
  expect((await table(player)).combat.combatants.every((c) => c.initiative !== null)).toBe(true);

  // Laptop: Chatzeile ganz sichtbar, freie Eingabe hinter „Formel“.
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await player.getByRole('button', { name: 'Verstanden' }).click();
  await expect(player.getByPlaceholder(/Nachricht/)).toBeInViewport({ ratio: 1 });
  const more = player.getByRole('button', { name: /^Formel/ });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await player.screenshot({ path: 'test-results/probeabend-protokoll.png' });

  // Verbindung weg: Hinweis bleibt am gescrollten Handy im Bild.
  await player.setViewportSize({ width: 390, height: 844 });
  await player.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
    (window as unknown as Win).__vtt.getState().setStatus('offline');
  });
  await expect(player.getByText('Verbindung unterbrochen')).toBeInViewport({ ratio: 1 });
  await player.screenshot({ path: 'test-results/probeabend-handy.png' });
  ws.close();
});
