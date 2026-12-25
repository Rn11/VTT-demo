import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Zustände enden von selbst (#254):
 * Schlaf nach TP auf die ausgewählte Figur, im Kartenmenü wachrütteln, danach Schwache Genesung
 * gegen das Gift aus dem Bogen am Handy (390 px).
 */

const PHONE = { width: 390, height: 844 };

type View = {
  tokens: Record<string, { conditions: string[] }>;
  selectToken(id: string | null): void;
};
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
type Vtt = { __vtt: { getState(): View } };
const conditionsOf = (page: Page, id: string) =>
  page.evaluate(
    (x) => (window as unknown as Vtt).__vtt.getState().tokens[x]?.conditions ?? null,
    id,
  );
const select = (page: Page, id: string) =>
  page.evaluate((x) => (window as unknown as Vtt).__vtt.getState().selectToken(x), id);

test('Schlaf, Wachrütteln und Schwache Genesung', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Wachrütteln', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: PHONE });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const upsert = (kind: string) => (m: Msg) => m.type === 'upsert' && m.kind === kind;
  await act({ type: 'edition.set', edition: '2014' }, () => true);
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    const s = await act({ type: 'scene.create', name: 'Lager' }, upsert('scene'));
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, upsert('adventure'));
  }
  await act({ type: 'fog.update', sceneId, enabled: false }, upsert('scene'));
  const alexId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const made = await act(
    { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
    upsert('character'),
  );
  const { id: ada } = made.item as { id: string };
  const spell = (name: string, level: number, roll: string) => ({
    kind: 'ability',
    name,
    level,
    qty: 1,
    note: 'Aktion, 27 m',
    roll,
    uses: null,
    usesMax: null,
  });
  await act(
    {
      type: 'character.update',
      id: ada,
      items: [spell('Schlaf', 1, '5d8'), spell('Schwache Genesung', 2, '')],
      values: { hp: 10, hpMax: 10, slotMax1: 2, slotMax2: 2 },
    },
    upsert('character'),
  );
  const place = async (name: string, x: number, owner: string | null) => {
    const m = await act(
      {
        type: 'token.create',
        sceneId,
        name,
        assetId: null,
        color: '#3355aa',
        x,
        y: 200,
        size: 1,
        hidden: false,
        ownerPlayerId: owner,
      },
      upsert('token'),
    );
    return (m.item as { id: string }).id;
  };
  const own = await place('Ada', 250, alexId);
  const wolf = await place('Wolf', 320, null);
  await act({ type: 'token.update', id: own, characterId: ada }, upsert('token'));
  await act({ type: 'token.update', id: wolf, hp: 4, hpMax: 11 }, upsert('token'));

  const alex = await pCtx.newPage();
  await alex.goto(`/a/${adv.id}`);
  await expect.poll(() => conditionsOf(alex, wolf)).toEqual([]);
  await alex.getByRole('tab', { name: 'Protokoll' }).click();
  await select(alex, wolf);
  const sleep = alex.getByTestId('quick-sleep');
  await expect(sleep).toHaveAttribute('title', /Wolf/);
  await sleep.click();
  await expect.poll(() => conditionsOf(alex, wolf)).toEqual(['unconscious']);
  await expect(alex.getByText('Wolf schläft ein.')).toBeVisible();

  // Vergiften, dann Schwache Genesung aus dem Bogen.
  await act(
    { type: 'token.update', id: wolf, conditions: ['unconscious', 'poisoned'] },
    upsert('token'),
  );
  await alex.getByRole('tab', { name: 'Charaktere' }).click();
  const cure = alex.getByTestId('cure-Schwache Genesung');
  if (!(await cure.isVisible())) await alex.getByText('Ada', { exact: true }).first().click();
  const button = cure.getByRole('button', { name: /vergiftet beenden/ });
  await button.scrollIntoViewIfNeeded();
  const box = (await button.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
  if (process.env.SHOT) await alex.screenshot({ path: `${process.env.SHOT}-genesung.png` });
  await button.click();
  await expect.poll(() => conditionsOf(alex, wolf)).toEqual(['unconscious']);
  await expect(button).toHaveCount(0);

  // Wachrütteln über das Kartenmenü: Rechtsklick am Rechner derselben Spielerin.
  const desk = await pCtx.newPage();
  await desk.setViewportSize({ width: 1280, height: 800 });
  await desk.goto(`/a/${adv.id}`);
  await expect.poll(() => conditionsOf(desk, wolf)).toEqual(['unconscious']);
  await desk.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const at = await desk.evaluate(
    ([x, y]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(x!, y!),
    [320, 200],
  );
  await desk.mouse.click(at.x, at.y, { button: 'right' });
  await desk.getByRole('menuitem', { name: 'Wachrütteln' }).click();
  await expect.poll(() => conditionsOf(desk, wolf)).toEqual([]);

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
