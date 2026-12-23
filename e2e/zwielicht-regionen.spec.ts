import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Regionen: Die SL zieht ein
 * Rechteck, macht daraus eine verborgene Falle; der Spieler sieht sie nicht. Läuft Ada hinein,
 * löst die Falle aus (Rettungswurf im Protokoll) und wird danach sichtbar.
 */

type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
type View = {
  tokens: Record<string, { name: string }>;
  scenes: Record<string, { regions?: { name: string; effect: string; trap?: object | null }[] }>;
};
const view = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<View>;

test('Regionen: SL zeichnet verborgene Falle, Betreten löst sie aus', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Fallen', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    const s = await act(
      { type: 'scene.create', name: 'Gang' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  }
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  await act({ type: 'scene.update', id: sceneId, darkness: 0 }, (m) => m.type === 'upsert');
  const ada = (
    await act(
      {
        type: 'token.create',
        sceneId,
        name: 'Ada',
        assetId: null,
        color: '#aa3333',
        x: 150,
        y: 200,
        size: 1,
        hidden: false,
        ownerPlayerId: playerId,
      },
      (m: Msg) => m.type === 'upsert' && m.kind === 'token',
    )
  ).item as { id: string };

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect.poll(async () => Object.values((await view(player)).tokens).length).toBe(1);

  // Rechteck aufziehen → neue Region (schwieriges Gelände, sichtbar).
  await gm.getByRole('button', { name: 'Regionen' }).click();
  await gm.getByRole('button', { name: 'Rechteck' }).click();
  const c0 = await toPage(gm, 350, 100);
  const c1 = await toPage(gm, 500, 300);
  await gm.mouse.move(c0.x, c0.y);
  await gm.mouse.down();
  await gm.mouse.move(c1.x, c1.y, { steps: 5 });
  await gm.mouse.up();
  const playerRegions = async () =>
    ((await view(player)).scenes[sceneId!]?.regions ?? []).map((r) => r.effect);
  await expect.poll(playerRegions).toEqual(['difficult']);

  // Zur Falle machen: wird verborgen, Spieler sieht nichts mehr.
  await gm.getByTestId('region-effect').selectOption('trap');
  await expect.poll(playerRegions).toEqual([]);

  // Zustand mit Dauer und Auslöser einstellen; kommt so beim Server an.
  await gm.getByLabel('Zustand bei Misserfolg: Falle').selectOption('poisoned');
  await gm.getByLabel(/Runden.*: Falle/).fill('3');
  await gm.getByTestId('region-trap-mode').selectOption('turn');
  const trap = async () => (await view(gm)).scenes[sceneId!]?.regions?.[0]?.trap;
  await expect
    .poll(trap)
    .toMatchObject({ condition: 'poisoned', rounds: 3, once: false, everyTurn: true });

  // Übergang: Regionen anderer Szenen stehen als Ziel zur Wahl.
  const wald = (
    await act(
      { type: 'scene.create', name: 'Wald' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    )
  ).item as { id: string };
  const edge = {
    name: 'Waldrand',
    points: [0, 0, 200, 0, 200, 200, 0, 200],
    effect: 'difficult',
    visible: true,
    trap: null,
    targetId: null,
    soundId: null,
    volume: 1,
  };
  await act(
    { type: 'region.save', sceneId: wald.id, region: edge },
    (m) => m.type === 'upsert' && m.kind === 'scene',
  );
  await gm.getByTestId('region-effect').selectOption('teleport');
  await gm.getByTestId('region-target').selectOption({ label: 'Waldrand' });
  await expect
    .poll(async () => (await view(gm)).scenes[sceneId!]?.regions?.[0])
    .toMatchObject({ effect: 'teleport', targetId: expect.any(String) });
  // click statt check: Der Haken folgt erst der Antwort des Servers.
  await gm.getByTestId('region-group').click();
  await expect
    .poll(async () => (await view(gm)).scenes[sceneId!]?.regions?.[0])
    .toMatchObject({ group: true });
  await gm.screenshot({ path: '/tmp/ziel.png' });
  await gm.getByTestId('region-effect').selectOption('trap');
  await gm.screenshot({ path: '/tmp/falle.png' });

  // Ada läuft hinein: Falle löst aus, ist danach sichtbar.
  await act({ type: 'token.move', id: ada.id, x: 425, y: 200 }, (m) => m.type === 'message');
  await expect.poll(playerRegions).toEqual(['trap']);
  await expect(player.getByText(/Falle ausgelöst/).first()).toBeVisible();

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
