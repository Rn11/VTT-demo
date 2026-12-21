import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL wählt zwei Figuren per Rahmen,
 * zieht sie gemeinsam (Spieler sieht beide am Ziel), nimmt es mit Strg+Z zurück und kopiert sie.
 */

type Tok = { id: string; name: string; x: number; y: number };
type State = { tokens: Record<string, Tok>; selectedTokenIds: string[] };
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<State>;
const places = async (page: Page) =>
  Object.fromEntries(Object.values((await state(page)).tokens).map((t) => [t.name, [t.x, t.y]]));

test('Lasso: Figuren per Rahmen wählen, gemeinsam ziehen, kopieren', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Lasso', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const made = await act({ type: 'scene.create', name: 'Halle' }, (m) => m.type === 'upsert');
  const scene = made.item as { id: string; gridSize: number };
  await act({ type: 'fog.update', sceneId: scene.id, enabled: false }, (m) => m.type === 'upsert');
  const g = scene.gridSize;
  const at = (col: number, row: number): [number, number] => [(col + 0.5) * g, (row + 0.5) * g];
  for (const [name, col, row] of [
    ['Ork', 4, 4],
    ['Troll', 6, 5],
    ['Wolf', 12, 4],
  ] as const) {
    const [x, y] = at(col, row);
    await act(
      {
        type: 'token.create',
        sceneId: scene.id,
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

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  for (const page of [gm, player]) {
    await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
    await expect.poll(async () => Object.keys((await state(page)).tokens).length).toBe(3);
  }
  const drag = async (from: [number, number], to: [number, number]) => {
    const a = await toPage(gm, ...from);
    const b = await toPage(gm, ...to);
    await gm.mouse.move(a.x, a.y);
    await gm.mouse.down();
    await gm.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    await gm.mouse.move(b.x, b.y, { steps: 4 });
    await gm.mouse.up();
  };
  const selected = async () => (await state(gm)).selectedTokenIds.length;

  // Werkzeug: Rahmen um Ork und Troll, der Wolf bleibt draußen.
  await gm.getByRole('button', { name: 'Figuren auswählen (Rahmen)' }).click();
  await drag(at(3, 3), at(8, 7));
  await expect.poll(selected).toBe(2);
  await gm.keyboard.press('Escape');

  // Ork ziehen: Troll folgt mit gleichem Abstand.
  await drag(at(4, 4), at(5, 8));
  await expect
    .poll(() => places(player))
    .toEqual({ Ork: at(5, 8), Troll: at(7, 9), Wolf: at(12, 4) });

  // Ein Schritt zurück für die ganze Gruppe.
  await gm.keyboard.press('Control+z');
  await expect
    .poll(() => places(player))
    .toEqual({ Ork: at(4, 4), Troll: at(6, 5), Wolf: at(12, 4) });

  // Umschalt+Ziehen ohne Werkzeug nimmt den Wolf dazu.
  await gm.keyboard.down('Shift');
  await drag(at(11, 3), at(13, 5));
  await gm.keyboard.up('Shift');
  await expect.poll(selected).toBe(3);

  // Kopieren und am Mauszeiger einfügen.
  await gm.keyboard.press('Control+c');
  const p = await toPage(gm, ...at(12, 9));
  await gm.mouse.move(p.x, p.y);
  await gm.keyboard.press('Control+v');
  await expect
    .poll(async () => Object.keys(await places(player)).sort())
    .toEqual(['Ork', 'Ork 2', 'Troll', 'Troll 2', 'Wolf', 'Wolf 2']);
  const now = await places(player);
  expect(now['Wolf 2']).toEqual(at(12, 9));
  expect(now['Ork 2']).toEqual(at(4, 9));

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
