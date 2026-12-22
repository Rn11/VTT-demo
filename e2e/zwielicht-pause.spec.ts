import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Spiel anhalten (#105): SL hält per
 * Knopf oder /pause an, alle sehen es, ein laufendes Ziehen des Spielers bricht ab.
 */

type Tok = { x: number; y: number };
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
const place = async (page: Page) => {
  const tokens = (await page.evaluate(
    () =>
      (
        window as unknown as { __vtt: { getState(): { tokens: Record<string, unknown> } } }
      ).__vtt.getState().tokens,
  )) as Record<string, Tok>;
  return Object.values(tokens).map((t) => [t.x, t.y]);
};

test('Spiel anhalten: Figuren der Spieler stehen still', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Pause', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const { ws, act, snapshot } = await gmSocket(gmCtx, baseURL!, adv.id);
  const made = await act({ type: 'scene.create', name: 'Halle' }, (m) => m.type === 'upsert');
  const scene = made.item as { id: string; gridSize: number };
  await act({ type: 'fog.update', sceneId: scene.id, enabled: false }, (m) => m.type === 'upsert');
  const at = (col: number, row: number): [number, number] => [
    (col + 0.5) * scene.gridSize,
    (row + 0.5) * scene.gridSize,
  ];
  const start = at(5, 5);
  const goal = at(8, 6);
  await act(
    {
      type: 'token.create',
      sceneId: scene.id,
      name: 'Alrik',
      assetId: null,
      color: '#3366aa',
      x: start[0],
      y: start[1],
      size: 1,
      hidden: false,
      ownerPlayerId: snapshot.players[0]!.id,
    },
    (m) => m.type === 'upsert' && m.kind === 'token',
  );
  ws.close();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect.poll(() => place(player)).toEqual([start]);
  const banner = player.getByTestId('pause-banner');
  await expect(player.getByRole('button', { name: 'Spiel anhalten' })).toHaveCount(0);

  const grab = async () => {
    const a = await toPage(player, ...start);
    const b = await toPage(player, ...goal);
    await player.mouse.move(a.x, a.y);
    await player.mouse.down();
    await player.mouse.move(b.x, b.y, { steps: 6 });
  };

  // Mitten im Ziehen angehalten: Figur springt zurück, Loslassen bewegt nichts.
  await grab();
  await gm.getByRole('button', { name: 'Spiel anhalten' }).click();
  await expect(banner).toBeVisible();
  await expect(gm.getByTestId('pause-banner')).toBeVisible();
  await player.mouse.up();
  await grab();
  await player.mouse.up();
  // Chat geht weiter; danach ist sicher auch ein etwaiger Zug beim Server angekommen.
  await player.locator('#chat-input').fill('Bin gleich da');
  await player.locator('#chat-input').press('Enter');
  await expect(gm.locator('.log')).toContainText('Bin gleich da');
  expect(await place(gm)).toEqual([start]);
  expect(await place(player)).toEqual([start]);

  // Fortsetzen per Chat-Befehl: Ziehen klappt wieder.
  await gm.locator('#chat-input').fill('/pause');
  await gm.locator('#chat-input').press('Enter');
  await expect(banner).toHaveCount(0);
  // Das Ziehen in der Pause hat die Karte verschoben: grab() rechnet die Stelle neu aus.
  await grab();
  await player.mouse.up();
  await expect.poll(() => place(gm)).toEqual([goal]);
});
