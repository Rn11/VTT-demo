import sharp from 'sharp';
import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL verbindet ein Objekt auf der Karte
 * mit einer Tür und gibt es frei; der Spieler zieht den Hebel und löscht ein freigegebenes Licht.
 */

type Thing = { id: string; usable?: boolean; lever?: { id: string }[]; on?: boolean };
type SceneState = { props: Thing[]; lights: Thing[]; doors: { id: string; open: boolean }[] };
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };

const sceneOf = (page: Page, id: string) =>
  page.evaluate(
    (sceneId) =>
      (
        window as unknown as { __vtt: { getState(): { scenes: Record<string, unknown> } } }
      ).__vtt.getState().scenes[sceneId],
    id,
  ) as Promise<SceneState>;

async function clickMap(page: Page, x: number, y: number) {
  const p = await page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
  await page.mouse.click(p.x, p.y);
}

async function openMap(page: Page, advId: string) {
  await page.goto(`/a/${advId}`);
  await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect(page.locator('.scene-curtain')).toHaveCount(0);
}

test('Hebel: SL verbindet auf der Karte, Spieler öffnet damit die Tür und löscht das Licht', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext();
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Hebel', samples: false } })
  ).json()) as { adventure: { id: string; inviteToken: string } };
  const playerCtx = await browser.newContext();
  const joined = (await (
    await playerCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } })
  ).json()) as { playerId?: string; player?: { id: string } };
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const isScene = (m: { type: string; kind?: string }) => m.type === 'upsert' && m.kind === 'scene';
  const scene = (await act({ type: 'scene.create', name: 'Torhaus' }, isScene)).item as {
    id: string;
    gridSize: number;
    mapWidth: number;
    mapHeight: number;
  };
  const sceneId = scene.id;
  await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  const g = scene.gridSize;
  const [cx, cy] = [
    Math.round(scene.mapWidth / 2 / g) * g,
    Math.round(scene.mapHeight / 2 / g) * g,
  ];
  const buffer = await sharp({
    create: { width: 100, height: 100, channels: 3, background: '#7a5a34' },
  })
    .png()
    .toBuffer();
  const file = { name: 'Hebel.png', mimeType: 'image/png', buffer };
  const up = await ctx.request.post(`/api/adventures/${adv.id}/assets`, { multipart: { file } });
  const { asset } = (await up.json()) as { asset: { id: string } };
  await act({ type: 'prop.add', sceneId, assetId: asset.id, x: cx, y: cy }, isScene);
  const door = [cx + 3 * g, cy - g, cx + 3 * g, cy + g];
  await act({ type: 'walls.update', sceneId, addDoor: door, doorLocked: true }, isScene);
  const look = { kind: 'torch', radius: 4, color: '#ffa64d', flicker: false };
  const light = { x: cx - 2 * g, y: cy + 2 * g };
  await act({ type: 'light.add', sceneId, ...light, look }, isScene);

  const gm = await ctx.newPage();
  await openMap(gm, adv.id);
  // Verbinden: Objekt wählen, Tür auf der Karte antippen.
  await gm.getByRole('button', { name: 'Objekte', exact: true }).click();
  const tools = gm.getByTestId('prop-tools');
  await tools.getByLabel('Objekt wählen').selectOption({ index: 1 });
  await tools.getByLabel('Spieler dürfen es bedienen').click();
  await expect(tools.getByText('Noch ohne Wirkung')).toBeVisible();
  await tools.getByRole('button', { name: 'Auf der Karte verbinden' }).click();
  await clickMap(gm, cx + 3 * g, cy);
  await expect(tools.getByTestId('prop-lever')).toContainText('Tür 1');
  await expect(tools.getByText('Noch ohne Wirkung')).toHaveCount(0);
  await gm.screenshot({ path: 'test-results/hebel-sl.png' });
  await tools.getByRole('button', { name: 'Fertig verbunden' }).click();
  await gm.getByRole('button', { name: 'Objekte', exact: true }).click();
  // Licht freigeben.
  await gm.getByRole('button', { name: 'Lichter', exact: true }).click();
  await clickMap(gm, light.x, light.y);
  await gm.getByLabel('Spieler dürfen es löschen und anzünden').click();
  await expect.poll(async () => (await sceneOf(gm, sceneId)).lights[0]!.usable).toBe(true);
  await gm.getByRole('button', { name: 'Lichter', exact: true }).click();

  const player = await playerCtx.newPage();
  await openMap(player, adv.id);
  const seen = await sceneOf(player, sceneId);
  expect(seen.props[0]!.usable).toBe(true);
  expect(seen.props[0]).not.toHaveProperty('lever');
  // Ohne Figur daneben: Hinweis statt Wirkung.
  await clickMap(player, cx + g / 2, cy);
  await expect(player.getByText('Zu weit weg')).toBeVisible();
  expect((await sceneOf(gm, sceneId)).doors[0]!.open).toBe(false);

  const owner = joined.playerId ?? joined.player?.id;
  const me = await player.evaluate(
    () =>
      (
        window as unknown as { __vtt: { getState(): { me: { playerId: string } } } }
      ).__vtt.getState().me.playerId,
  );
  const look2 = { name: 'Held', assetId: null, color: '#3366aa', size: 1, hidden: false };
  const at = { x: cx - 1.5 * g, y: cy + 0.5 * g };
  await act(
    { type: 'token.create', sceneId, ...look2, ...at, ownerPlayerId: owner ?? me },
    (m) => m.type === 'upsert' && m.kind === 'token',
  );
  await clickMap(player, cx + g / 2, cy);
  await expect.poll(async () => (await sceneOf(player, sceneId)).doors[0]!.open).toBe(true);
  await player.screenshot({ path: 'test-results/hebel-spieler.png' });
  await clickMap(player, light.x, light.y);
  await expect.poll(async () => (await sceneOf(player, sceneId)).lights[0]!.on).toBe(false);
  await clickMap(player, light.x, light.y);
  await expect.poll(async () => (await sceneOf(player, sceneId)).lights[0]!.on).toBe(true);

  ws.close();
  await playerCtx.close();
  await ctx.close();
});
