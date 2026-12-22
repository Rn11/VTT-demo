import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Zaubereffekte: Alex sieht Feuer
 * beim Treffer und Heilung auf der eigenen Figur; abgeschaltet bleibt die Karte ruhig.
 */

const effects = (page: Page) =>
  page.evaluate(() => [
    ...(window as unknown as { __vttMap: { spells: { recent: string[] } } }).__vttMap.spells.recent,
  ]);

test('Zaubereffekte: Treffer und Heilung, abschaltbar', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Effekte', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const upsert = (kind: string) => (m: Msg) => m.type === 'upsert' && m.kind === kind;
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    const s = await act({ type: 'scene.create', name: 'Turm' }, upsert('scene'));
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  }
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  await act({ type: 'scene.update', id: sceneId, darkness: 0 }, (m) => m.type === 'upsert');
  const { id } = (
    await act(
      {
        type: 'token.create',
        sceneId,
        name: 'Ada',
        assetId: null,
        color: '#aa3333',
        x: 300,
        y: 300,
        size: 1,
        hidden: false,
        ownerPlayerId: playerId,
      },
      upsert('token'),
    )
  ).item as { id: string };
  await act({ type: 'token.update', id, hp: 10, hpMax: 40 }, upsert('token'));

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect(player.getByTestId('map').locator('canvas')).toBeVisible();

  const fireBolt = () =>
    act(
      {
        type: 'dice.roll',
        expression: '1d20+30',
        label: 'Feuerpfeil',
        hidden: false,
        attack: { targetIds: [id], damage: '1d10', damageType: 'fire' },
      },
      (m) => m.type === 'message',
    );
  const heal = () => act({ type: 'token.hpDelta', ids: [id], delta: 3 }, upsert('token'));
  await heal();
  await expect.poll(() => effects(player)).toEqual(['heal']);
  // Ein natürlicher Einser verfehlt immer: notfalls noch einmal würfeln.
  await expect
    .poll(async () => {
      await fireBolt();
      return effects(player);
    })
    .toContain('fire');

  // Abschalten: weitere Heilung bleibt ohne Effekt (die TP kommen trotzdem an).
  await player.evaluate(() => localStorage.setItem('vtt.spellFx', 'off'));
  await player.reload();
  await player.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const hp = () =>
    player.evaluate(
      (tid) =>
        (
          window as unknown as {
            __vtt: { getState(): { tokens: Record<string, { hp: number } | undefined> } };
          }
        ).__vtt.getState().tokens[tid]?.hp,
      id,
    );
  await expect.poll(hp).toBe(13);
  await heal();
  await expect.poll(hp).toBe(16);
  expect(await effects(player)).toEqual([]);

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
