import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Schaden steht im Protokoll und geht
 * mit einem Klick zurück, auch am Handy (390 px). Spieler lesen nur eigene Figuren mit.
 */

type View = { tokens: Record<string, { name: string; hp: number | null }> };
const hpOf = (page: Page, id: string) =>
  page.evaluate(
    (x) =>
      (window as unknown as { __vtt: { getState(): View } }).__vtt.getState().tokens[x]?.hp ?? null,
    id,
  );

test('Schaden im Protokoll zurücknehmen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Zurück', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const upsert = (kind: string) => (m: Msg) => m.type === 'upsert' && m.kind === kind;
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    const s = await act({ type: 'scene.create', name: 'Gang' }, upsert('scene'));
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, upsert('adventure'));
  }
  const makeToken = async (name: string, ownerPlayerId: string | null) => {
    const base = { assetId: null, color: '#aa3333', y: 200, size: 1, hidden: false };
    const m = await act(
      { type: 'token.create', sceneId, name, x: ownerPlayerId ? 150 : 350, ownerPlayerId, ...base },
      upsert('token'),
    );
    const { id } = m.item as { id: string };
    await act({ type: 'token.update', id, hp: 15, hpMax: 15 }, upsert('token'));
    return id;
  };
  const ada = await makeToken('Ada', playerId);
  const orc = await makeToken('Ork', null);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await expect.poll(() => hpOf(gm, orc)).toBe(15);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect.poll(() => hpOf(player, ada)).toBe(15);

  await act({ type: 'token.hpDelta', ids: [orc, ada], delta: -7 }, upsert('token'));
  await expect.poll(() => hpOf(gm, orc)).toBe(8);
  await expect(player.getByTestId('hp-log')).toContainText('Ada: −7 LP');
  await expect(player.getByTestId('hp-log')).not.toContainText('Ork');
  await expect(player.getByTestId('hp-undo')).toHaveCount(0);

  const entry = gm.getByTestId('hp-log');
  if (!(await entry.isVisible())) await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(entry).toContainText('Ork: −7 LP');
  const button = gm.getByTestId('hp-undo');
  await button.scrollIntoViewIfNeeded();
  const box = (await button.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-vorher.png` });
  await button.click();
  await expect.poll(() => hpOf(gm, orc)).toBe(15);
  await expect.poll(() => hpOf(player, ada)).toBe(15);
  await expect(gm.getByTestId('hp-undone')).toBeVisible();
  await expect(player.getByTestId('hp-undone')).toBeVisible();
  await expect(button).toHaveCount(0);
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-nachher.png` });

  // Von Hand eingetippte LP stehen ebenso im Protokoll.
  await act({ type: 'token.update', id: orc, hp: 12 }, upsert('token'));
  const typed = gm.getByTestId('hp-log').filter({ hasText: 'von Hand' });
  await expect(typed).toContainText('Ork: −3 LP');
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-hand.png` });
  await typed.getByTestId('hp-undo').click();
  await expect.poll(() => hpOf(gm, orc)).toBe(15);
  await expect(typed.getByTestId('hp-undone')).toBeVisible();

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
