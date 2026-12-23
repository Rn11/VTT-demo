import { cellAt, cellCenter, cellKey, cellSpec, isRevealed, type Scene } from '@vtt/shared';
import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Überlandkarte: Die SL malt Gelände,
 * wählt ein Ziel, schickt die Figur los; Uhr und Nebel folgen, die Begegnung hält sie auf.
 */

type State = {
  scenes: Record<string, Scene>;
  tokens: Record<string, { x: number; y: number }>;
  time: { seconds: number } | null;
};
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<State>;
const HOUR = 3600;

test('Reisen: Gelände malen, Ziel wählen, Begegnung hält unterwegs an', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Reise', samples: false } })
    ).json()
  ).adventure as { id: string };
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const made = await act({ type: 'scene.create', name: 'Mark' }, (m) => m.type === 'upsert');
  const { id } = made.item as Scene;
  const isScene = (m: { type: string; kind?: unknown }) =>
    m.type === 'upsert' && m.kind === 'scene';
  const updated = await act(
    { type: 'scene.update', id, gridType: 'hex', gridSize: 140, gridDistance: 9, gridUnit: 'km' },
    isScene,
  );
  const spec = cellSpec(updated.item as Scene);
  const at = (a: number) => cellCenter({ a, b: 4 }, spec);
  await act({ type: 'fog.update', sceneId: id, enabled: true }, isScene);
  await act(
    { type: 'table.create', name: 'Waldwege', rows: ['Drei Wölfe'] },
    (m) => m.type === 'upsert' && m.kind === 'rollTable',
  );
  await act(
    {
      type: 'token.create',
      sceneId: id,
      name: 'Alrik',
      assetId: null,
      color: '#aa3333',
      x: Math.round(at(3).x),
      y: Math.round(at(3).y),
      size: 1,
      hidden: false,
      ownerPlayerId: null,
    },
    (m) => m.type === 'upsert' && m.kind === 'token',
  );

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect.poll(async () => Object.keys((await state(gm)).tokens).length).toBe(1);
  const click = async (p: { x: number; y: number }) => {
    const q = await toPage(gm, p.x, p.y);
    await gm.mouse.click(q.x, q.y);
  };
  const scene = async () => (await state(gm)).scenes[id]!;
  const clock = async () => (await state(gm)).time!.seconds;
  const cellOfToken = async () =>
    cellKey(cellAt(Object.values((await state(gm)).tokens)[0]!, spec));

  await gm.getByRole('button', { name: 'Reisen', exact: true }).click();
  const box = gm.getByRole('group', { name: 'Reisen', exact: true });
  await expect(box).toContainText('Wähle die Figuren aus');
  // Figur wählen geht nur mit freier Hand; das Feld bleibt offen.
  await box.getByRole('button', { name: 'Ziel wählen' }).click();
  await click(at(3));
  await expect(box.getByTestId('travel-plan')).toContainText('Es reisen: Alrik');

  await box.getByRole('button', { name: 'Gelände malen' }).click();
  await box.getByRole('button', { name: 'Wald', exact: true }).click();
  const [a, b] = [await toPage(gm, at(6).x, at(6).y), await toPage(gm, at(7).x, at(7).y)];
  await gm.mouse.move(a.x, a.y);
  await gm.mouse.down();
  await gm.mouse.move(b.x, b.y, { steps: 3 });
  await gm.mouse.up();
  await expect
    .poll(async () => (await scene()).travel?.cells)
    .toEqual({ '6,4': 'forest', '7,4': 'forest' });

  // Ohne Tabelle: zwei Felder Ebene, je 2 Std.
  await box.getByRole('button', { name: 'Ziel wählen' }).click();
  await click(at(5));
  await expect(box.getByTestId('travel-plan')).toContainText('2 Feld(er) · 18 km · 4 Std. 0 Min.');
  const start = await clock();
  await box.getByRole('button', { name: 'Losziehen' }).click();
  await expect.poll(cellOfToken).toBe('5,4');
  await expect.poll(async () => (await clock()) - start).toBe(4 * HOUR);
  const { fog } = await scene();
  expect([1, 4, 6, 8].map((x) => isRevealed(fog, at(x).x, at(x).y))).toEqual([
    false,
    true,
    true,
    false,
  ]);

  // Sichere Begegnung im Wald: Halt nach dem ersten von drei Feldern.
  await box.getByLabel('Begegnung je Feld (%)').fill('100');
  await box.getByLabel('Begegnung je Feld (%)').blur();
  await box.getByText('Tabellen für Begegnungen').click();
  await box
    .getByRole('combobox', { name: 'Wald', exact: true })
    .selectOption({ label: 'Waldwege' });
  await expect.poll(async () => Object.keys((await scene()).travel!.tables)).toEqual(['forest']);
  await expect.poll(async () => (await scene()).travel!.chance).toBe(100);
  await click(at(8));
  await expect(box.getByTestId('travel-plan')).toContainText('3 Feld(er)');
  if (process.env.SHOT) await gm.screenshot({ path: process.env.SHOT });
  await box.getByRole('button', { name: 'Losziehen' }).click();
  await expect(box.getByTestId('table-result')).toContainText('Drei Wölfe');
  await expect.poll(cellOfToken).toBe('6,4');
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-2.png` });

  // Zwischenziel und Tagesmarsch: über 8,4 zurück nach 5,4, 16 Std. mit einem Nachtlager.
  await box.getByLabel('Begegnung je Feld (%)').fill('0');
  await box.getByLabel('Begegnung je Feld (%)').blur();
  await box.getByLabel('Tagesmarsch').selectOption({ label: 'Nachtlager' });
  // Haken folgt erst der Antwort des Servers: klicken statt check(), das prüft sofort.
  await box.getByLabel('Vorräte verbrauchen').click();
  await box.getByLabel('Jagen: SG (0 = nie)').fill('12');
  await box.getByLabel('Jagen: SG (0 = nie)').blur();
  await expect
    .poll(async () => (await scene()).travel)
    .toMatchObject({
      chance: 0,
      march: 'camp',
      supplies: true,
      forageDc: 12,
    });
  await click(at(8));
  await click(at(4));
  await expect(box.getByTestId('travel-plan')).toContainText('6 Feld(er)');
  await box.getByRole('button', { name: 'Letztes Ziel entfernen (2)' }).click();
  await expect(box.getByTestId('travel-plan')).toContainText('2 Feld(er)');
  await click(at(5));
  await expect(box.getByTestId('travel-plan')).toContainText(
    '1 Nachtlager · mit Rast 32 Std. 0 Min.',
  );
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-3.png` });
  const noon = await clock();
  await box.getByRole('button', { name: 'Losziehen' }).click();
  await expect.poll(cellOfToken).toBe('5,4');
  await expect.poll(async () => (await clock()) - noon).toBe(32 * HOUR);

  // Einzelnes Feld wieder zudecken.
  await gm.getByRole('button', { name: 'Nebel-Werkzeuge' }).click();
  await gm.getByRole('button', { name: 'Zudecken: einzelne Felder' }).click();
  await click(at(4));
  await expect.poll(async () => isRevealed((await scene()).fog, at(4).x, at(4).y)).toBe(false);

  // Hunger: Tageswechsel ohne Vorrat steht im Bogen, die SL macht satt.
  const hero = await act(
    { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: null },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  const heroId = (hero.item as { id: string }).id;
  await act(
    { type: 'character.update', id: heroId, values: { hungerDays: 2, con: 10 } },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  await gm.getByTestId('game-time').getByRole('button').first().click();
  const daily = gm.getByRole('button', { name: 'Jeder Tag kostet Rationen' });
  await daily.click();
  await expect(daily).toHaveAttribute('aria-pressed', 'true');
  await gm.getByTestId('game-time').getByRole('button').first().click();
  await gm.getByRole('tab', { name: /Charaktere/ }).click();
  await gm.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const hunger = gm.getByTestId('hunger-note');
  await expect(hunger).toContainText('Hunger: 2 Tag(e)');
  await hunger.scrollIntoViewIfNeeded();
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-4.png` });
  await hunger.getByRole('button', { name: 'Essen' }).click();
  await expect(hunger).toHaveCount(0);

  ws.close();
  await gmCtx.close();
});
