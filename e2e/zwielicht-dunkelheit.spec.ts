import { expect, test, type Page } from '@playwright/test';
import { gmSocket, type Msg } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Magische Dunkelheit: Der Spieler
 * setzt sie per Kartenwerkzeug auf einen Ork; der verschwindet bei ihm. Die Zone hängt an Adas
 * Konzentration und endet mit ihr. Fliegen: liegend im Flug zeigt der SL einen Sturz-Hinweis.
 */

type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
type View = {
  tokens: Record<string, { name: string }>;
  scenes: Record<string, { darkZones?: unknown[] }>;
};
const view = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<View>;

test('Magische Dunkelheit verbirgt, endet mit Konzentration; liegend im Flug zeigt Sturz', async ({
  browser,
  baseURL,
}) => {
  // Zwei Seiten mit Dunkelheitszone (Software-WebGL): auf langsamen CI-Läufern bis ~60 s, vgl. zugaenglichkeit.
  test.setTimeout(120_000);
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Dunkel', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    const s = await act(
      { type: 'scene.create', name: 'Gruft' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  }
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  await act({ type: 'scene.update', id: sceneId, darkness: 0 }, (m) => m.type === 'upsert');
  const upsert = (kind: string, name: string) => (m: Msg) =>
    m.type === 'upsert' && m.kind === kind && (m.item as { name: string }).name === name;
  const ada = (
    await act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: playerId },
      upsert('character', 'Ada'),
    )
  ).item as { id: string };
  const token = async (name: string, x: number, owner: string | null) =>
    (
      await act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#aa3333',
          x,
          y: 200,
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        },
        upsert('token', name),
      )
    ).item as { id: string; x: number; y: number };
  await token('Ada', 150, playerId);
  const orc = await token('Ork', 450, null);
  // Ada konzentriert sich auf „Dunkelheit“ (SL würfelt für sie).
  await act(
    { type: 'dice.roll', expression: '1d4', label: 'Dunkelheit', as: ada.id, concentration: true },
    (m) => m.type === 'message',
  );

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect.poll(async () => Object.values((await view(player)).tokens).length).toBe(2);

  // Ein Klick mit dem Werkzeug setzt den Zauber (Radius 3 Felder) auf den Ork.
  await player.getByRole('button', { name: 'Zeichnen' }).click();
  await player.getByRole('button', { name: 'Magische Dunkelheit' }).click();
  const at = await toPage(player, orc.x, orc.y);
  await player.mouse.click(at.x, at.y);
  await expect
    .poll(async () => (await view(player)).scenes[sceneId]?.darkZones?.length ?? 0)
    .toBe(1);
  await expect
    .poll(async () => Object.values((await view(player)).tokens).map((t) => t.name))
    .toEqual(['Ada']);
  await player.keyboard.press('Escape');

  // Fliegen + liegend: Hinweis auf Sturz für die SL.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(
    () =>
      'Ork' in
        Object.fromEntries(
          Object.values(
            (window as unknown as { __vtt?: { getState(): View } }).__vtt?.getState().tokens ?? {},
          ).map((t) => [t.name, 1]),
        ) && !!(window as unknown as { __vttMap?: unknown }).__vttMap,
  );
  const orcAt = await toPage(gm, orc.x, orc.y);
  await gm.mouse.click(orcAt.x, orcAt.y);
  await gm
    .getByTestId('selected-token-chip')
    .getByRole('button', { name: /Bearbeiten/ })
    .click();
  await gm.getByRole('button', { name: /fliegend/ }).click();
  await expect(gm.getByTestId('fall-hint')).toHaveCount(0);
  await gm.getByRole('button', { name: /^\S+ liegend$/ }).click();
  await expect(gm.getByTestId('fall-hint')).toContainText(/stürzt/);

  // Neue Konzentration beendet „Dunkelheit“: Zone weg, der Ork taucht wieder auf.
  await act(
    { type: 'dice.roll', expression: '1d4', label: 'Segen', as: ada.id, concentration: true },
    (m) => m.type === 'message',
  );
  await expect
    .poll(async () => (await view(player)).scenes[sceneId]?.darkZones?.length ?? 0)
    .toBe(0);
  await expect.poll(async () => Object.values((await view(player)).tokens).length).toBe(2);

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
