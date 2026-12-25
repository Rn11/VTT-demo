import type { Scene, Token } from '@vtt/shared';
import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Aus dem Ergebnis einer Tabelle wird
 * eine Begegnung: auf der Karte verdeckt, von der Überlandkarte samt Gruppe gleich in den Kampf.
 */

type State = { tokens: Record<string, Token>; adventure: { activeSceneId: string } };
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<State>;

test('Würfelergebnis als Begegnung setzen, auch von der Überlandkarte', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Zufall', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const joined = await pCtx.request.post(`/api/join/${adv.inviteToken}`, {
    data: { name: 'Alex' },
  });
  expect(joined.ok()).toBe(true);
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const ownerPlayerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const newScene = async (name: string) =>
    (
      (
        await act(
          { type: 'scene.create', name },
          (m) => m.type === 'upsert' && m.kind === 'scene' && (m.item as Scene).name === name,
        )
      ).item as Scene
    ).id;
  const road = await newScene('Hohlweg');
  const land = await newScene('Mark');
  await act(
    { type: 'scene.update', id: land, gridDistance: 10, gridUnit: 'km' },
    (m) => m.type === 'upsert' && m.kind === 'scene',
  );
  await act({ type: 'scene.activate', id: land }, (m) => m.type === 'upsert');
  await act(
    {
      type: 'token.create',
      sceneId: land,
      name: 'Mira',
      assetId: null,
      color: '#3366aa',
      x: 300,
      y: 300,
      size: 1,
      hidden: false,
      ownerPlayerId,
    },
    (m) => m.type === 'upsert' && m.kind === 'token',
  );
  await act(
    {
      type: 'table.create',
      name: 'Wegelagerer',
      rows: ['Drei Goblins und 1 Hobgoblin, dazu 2 Schattenbestien'],
    },
    (m) => m.type === 'upsert' && m.kind === 'rollTable',
  );
  ws.close();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await gm.getByRole('tab', { name: 'Tabellen' }).click();
  const result = gm.getByTestId('table-result');
  const roll = async () => {
    await gm.getByTestId('roll-table').getByRole('button', { name: 'Verdeckt würfeln' }).click();
    await result
      .getByRole('button', { name: 'Als Begegnung setzen: 3× Goblin, 1× Hobgoblin' })
      .click();
  };

  // Überlandkarte: erst die Szene wählen; die Gruppe kommt mit, der Kampf beginnt.
  await roll();
  await expect(result).toContainText('Nicht im Kompendium: 2 Schattenbestien');
  const place = result.getByRole('button', { name: 'Setzen', exact: true });
  await expect(place).toBeDisabled();
  const scenes = result.getByLabel('Szene', { exact: true });
  await expect(scenes.getByRole('option')).toHaveText(['Szene wählen …', 'Hohlweg']);
  await scenes.selectOption({ label: 'Hohlweg' });
  const goblins = result.getByLabel('Anzahl Goblin', { exact: true });
  await goblins.fill('2');
  await goblins.press('Tab');
  await result.getByRole('checkbox', { name: 'Figuren verdeckt' }).uncheck();
  await result.getByRole('checkbox', { name: 'Gleich in den Kampf' }).check();
  await gm.getByRole('button', { name: 'Verstanden' }).click();
  await place.scrollIntoViewIfNeeded();
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-1.png` });
  await place.click();
  await expect(result).toHaveCount(0);

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  const bar = player.locator('.initiative-bar');
  await expect(bar).toContainText('Runde 1');
  await expect(bar.locator('li', { hasText: 'oblin' })).toHaveCount(3);
  await expect(bar.locator('li', { hasText: 'Mira' })).toHaveCount(1);
  const now = await state(gm);
  expect(now.adventure.activeSceneId).toBe(road);
  const names = (id: string) =>
    Object.values(now.tokens)
      .filter((x) => x.sceneId === id)
      .map((x) => x.name)
      .toSorted();
  expect(names(road)).toEqual(['Goblin', 'Goblin 2', 'Hobgoblin', 'Mira']);
  expect(names(land)).toEqual(['Mira']);

  // Auf der Karte selbst: Die Szene steht schon da, die Figuren kommen verdeckt dazu.
  await roll();
  await expect(scenes).toHaveValue(road);
  await place.click();
  const hidden = async () =>
    Object.values((await state(gm)).tokens).filter((x) => x.sceneId === road && x.hidden).length;
  await expect.poll(hidden).toBe(4);
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-2.png` });
  expect(Object.values((await state(player)).tokens)).toHaveLength(4);
  await gmCtx.close();
  await pCtx.close();
});
