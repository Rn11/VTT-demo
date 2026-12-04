import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Erkundeter Nebel: Was Adas Fackel
 * in der Finsternis beleuchtet hat, bleibt für den Spieler gedimmt; die SL vergisst es per Knopf.
 */

type Explored = { bits: string } | null;
const explored = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __vtt: { getState(): { explored: Explored } } }).__vtt.getState()
        .explored,
  );

test('Erkundeter Nebel bleibt gedimmt, SL setzt zurück', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Erkundet', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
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
  const isUp = (m: Msg) => m.type === 'upsert';
  await act({ type: 'fog.update', sceneId, enabled: false }, isUp);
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
      (m) => m.type === 'upsert' && m.kind === 'token',
    )
  ).item as { id: string };
  await act({ type: 'token.update', id: ada.id, light: 1 }, isUp);
  await act({ type: 'scene.update', id: sceneId, darkness: 1 }, isUp);

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect.poll(async () => (await explored(player))?.bits ?? '').not.toBe('');
  const first = (await explored(player))!.bits;

  // Ada zieht weiter: Erkundetes wächst.
  await act({ type: 'token.move', id: ada.id, x: 900, y: 600 }, isUp);
  await expect.poll(async () => (await explored(player))?.bits).not.toBe(first);
  const grown = (await explored(player))!.bits;

  // SL: Nebel-Werkzeuge → „Erkundetes vergessen“: nur das gerade Gesehene bleibt.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('button', { name: 'Nebel-Werkzeuge' }).click();
  await gm.getByRole('button', { name: 'Erkundetes vergessen' }).click();
  await expect.poll(async () => (await explored(player))?.bits).not.toBe(grown);
  expect((await explored(player))?.bits).not.toBe(first);
});
