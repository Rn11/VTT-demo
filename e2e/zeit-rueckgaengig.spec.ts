import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL legt eine Figur an und
 * verschiebt sie; Strg+Z nimmt Schritt für Schritt zurück (Spieler sieht es), Strg+Y wiederholt.
 */

type Dbg = { state(): { status: string; counts: Record<string, number> } };
const tokenCount = (page: import('@playwright/test').Page) =>
  page.evaluate(
    () => (window as unknown as { __vttDebug: Dbg }).__vttDebug.state().counts.tokens ?? 0,
  );

test('Rückgängig/Wiederholen: SL nimmt Figur per Strg+Z zurück', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Rückgängig', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  // Ohne Beispielinhalte gibt es noch keine Szene: anlegen (wird automatisch aktiv).
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const scene = await act({ type: 'scene.create', name: 'Höhle' }, (m) => m.type === 'upsert');
  const sceneId = (scene.item as { id: string }).id;

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}?debug=1`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}?debug=1`);
  const undo = gm.getByRole('button', { name: 'Rückgängig (Strg+Z)' });
  const redo = gm.getByRole('button', { name: 'Wiederholen (Strg+Y)' });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();

  await act(
    {
      type: 'token.create',
      sceneId,
      name: 'Ork',
      assetId: null,
      color: '#aa3333',
      x: 200,
      y: 200,
      size: 1,
      hidden: false,
      ownerPlayerId: null,
    },
    (m) => m.type === 'history',
  );
  ws.close();
  await expect(undo).toBeEnabled();
  // Erster Zugriff nach dem Laden: der Start der Karte (Software-WebGL) blockiert die Seite
  // auf langsamen CI-Rechnern über 5 s, die Figur ist dann längst angekommen.
  await expect.poll(() => tokenCount(player), { timeout: 20_000 }).toBe(1);

  await gm.getByTestId('map').click({ position: { x: 600, y: 400 } });
  await gm.keyboard.press('Control+z');
  await expect.poll(() => tokenCount(player)).toBe(0);
  await expect(undo).toBeDisabled();
  await expect(redo).toBeEnabled();

  await gm.keyboard.press('Control+y');
  await expect.poll(() => tokenCount(player)).toBe(1);
  await expect(redo).toBeDisabled();

  await undo.click();
  await expect.poll(() => tokenCount(gm)).toBe(0);
});
