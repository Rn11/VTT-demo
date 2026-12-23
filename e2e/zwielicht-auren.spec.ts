import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Zauberflächen: Alex setzt ein Netz
 * aus dem Bogen per Klick auf die Karte und legt danach Geistige Wächter als Aura um Ada; der
 * Ork verliert beim Betreten TP.
 */

type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
type Areas = { areas?: { name: string; shape?: string; angle?: number; x: number; y: number }[] };
type View = { tokens: Record<string, Areas>; scenes: Record<string, Areas> };
const view = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<View>;

test('Zauberflächen: Netz per Klick setzen, Aura wirkt beim Betreten', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Auren', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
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
    await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  }
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  await act({ type: 'scene.update', id: sceneId, darkness: 0 }, (m) => m.type === 'upsert');
  const ch = (
    await act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: playerId },
      upsert('character'),
    )
  ).item as { id: string };
  const ability = (name: string) => ({
    kind: 'ability',
    name,
    qty: 1,
    note: '',
    roll: '',
    uses: null,
    usesMax: null,
  });
  await act(
    {
      type: 'character.update',
      id: ch.id,
      items: [
        ability('Netz'),
        ability('Mondstrahl'),
        ability('Feuerwand'),
        ability('Geistige Wächter'),
        ability('Nebelwolke'),
      ],
    },
    upsert('character'),
  );
  const makeToken = async (name: string, x: number, owner: string | null) =>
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
        (m: Msg) => upsert('token')(m) && (m.item as { name: string }).name === name,
      )
    ).item as { id: string };
  const ada = await makeToken('Ada', 150, playerId);
  const orc = await makeToken('Ork', 900, null);
  await act({ type: 'token.update', id: orc.id, hp: 90, hpMax: 90 }, upsert('token'));

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await player.getByRole('tab', { name: /Charaktere/ }).click();
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();

  // Netz: Knopf, dann Klick auf die Karte.
  await player.getByTestId('area-Netz').getByRole('button', { name: 'Auf Karte setzen' }).click();
  const at = await toPage(player, 500, 400);
  await player.mouse.move(at.x, at.y);
  await player.mouse.click(at.x, at.y);
  const names = async (kind: 'scenes' | 'tokens', id: string) =>
    ((await view(player))[kind][id]?.areas ?? []).map((a) => a.name);
  await expect.poll(() => names('scenes', sceneId!)).toEqual(['Netz']);

  // Mondstrahl löst das Netz ab, danach per Knopf versetzen.
  const openSheet = () => player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  await openSheet();
  const beam = player.getByTestId('area-Mondstrahl');
  await beam.getByRole('button', { name: 'Auf Karte setzen' }).click();
  await player.mouse.click(at.x, at.y);
  await expect.poll(() => names('scenes', sceneId!)).toEqual(['Mondstrahl']);
  await openSheet();
  await beam.getByRole('button', { name: 'Versetzen' }).click();
  await expect(player.getByText('höchstens 12 Felder')).toBeVisible();
  const next = await toPage(player, 600, 300);
  await player.mouse.move(next.x, next.y);
  await player.mouse.click(next.x, next.y);
  const beamX = async () =>
    Math.round(((await view(player)).scenes[sceneId!]?.areas?.[0]?.x ?? 0) / 10);
  await expect.poll(beamX).toBe(60);

  // Feuerwand: vom Anfang nach unten ziehen; ersetzt den Mondstrahl (Konzentration).
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  await player
    .getByTestId('area-Feuerwand')
    .getByRole('button', { name: 'Auf Karte setzen' })
    .click();
  const from = await toPage(player, 600, 100);
  const to = await toPage(player, 600, 400);
  await player.mouse.move(from.x, from.y);
  await player.mouse.down();
  await player.mouse.move(to.x, to.y, { steps: 4 });
  await player.mouse.up();
  await expect.poll(() => names('scenes', sceneId!)).toEqual(['Feuerwand']);
  const wall = (await view(player)).scenes[sceneId!]!.areas![0]!;
  expect(wall.shape).toBe('line');
  // Der Anfang rastet ein, darum nur ungefähr senkrecht.
  expect(Math.abs(wall.angle! - 90)).toBeLessThan(15);
  if (process.env['AREA_SHOT'])
    await player.screenshot({ path: `${process.env['AREA_SHOT']}.wand.png` });

  // Dieselbe Wand als Ring, Hitze innen: ein Klick auf die Mitte.
  await openSheet();
  const fire = player.getByTestId('area-Feuerwand');
  // Viele Angaben: Die Zeile bricht um, der Knopf ragt nicht über den Bogen hinaus.
  const button = (await fire.getByRole('button', { name: 'Auf Karte setzen' }).boundingBox())!;
  const area = (await fire.boundingBox())!;
  expect(button.x + button.width).toBeLessThanOrEqual(area.x + area.width);
  await fire.getByRole('combobox', { name: /^Art/ }).selectOption('ring');
  await fire.getByRole('combobox', { name: /^Hitzeseite/ }).selectOption('right');
  await fire.getByRole('button', { name: 'Auf Karte setzen' }).click();
  await player.mouse.move(at.x, at.y);
  await player.mouse.click(at.x, at.y);
  await expect
    .poll(async () => (await view(player)).scenes[sceneId!]!.areas![0])
    .toMatchObject({ shape: 'ring', cells: 2, heat: { side: 'right', cells: 2 }, obscures: true });
  if (process.env['AREA_SHOT'])
    await player.screenshot({ path: `${process.env['AREA_SHOT']}.ring.png` });

  // Nebelwolke zwischen Ada und dem Ork: Er verschwindet, bis sie endet.
  const sees = async () => !!(await view(player)).tokens[orc.id];
  expect(await sees()).toBe(true);
  await openSheet();
  const cloud = player.getByTestId('area-Nebelwolke');
  await cloud.getByRole('button', { name: 'Auf Karte setzen' }).click();
  const mid = await toPage(player, 500, 200);
  await player.mouse.move(mid.x, mid.y);
  await player.mouse.click(mid.x, mid.y);
  await expect.poll(() => names('scenes', sceneId!)).toEqual(['Nebelwolke']);
  await expect.poll(sees).toBe(false);
  if (process.env['AREA_SHOT'])
    await player.screenshot({ path: `${process.env['AREA_SHOT']}.nebel.png` });

  // Wand daneben: Die Wolke zieht um ihr Ende; Rechtsklick der SL auf leere Karte: Wind.
  await act({ type: 'walls.update', sceneId, add: [560, 0, 560, 210] }, upsert('scene'));
  expect((await view(player)).scenes[sceneId!]!.areas![0]).toMatchObject({ air: 'cloud' });
  if (process.env['AREA_SHOT'])
    await player.screenshot({ path: `${process.env['AREA_SHOT']}.ecke.png` });
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect.poll(async () => (await view(gm)).scenes[sceneId!]?.areas?.length).toBe(1);
  const empty = await toPage(gm, 500, 420);
  await gm.mouse.click(empty.x, empty.y, { button: 'right' });
  if (process.env['AREA_SHOT'])
    await gm.screenshot({ path: `${process.env['AREA_SHOT']}.menue.png` });
  await gm.getByRole('menuitem', { name: 'Wind: Wolken auflösen' }).click();
  await expect.poll(() => names('scenes', sceneId!)).toEqual([]);
  await expect.poll(sees).toBe(true);
  await gm.close();
  await act({ type: 'walls.update', sceneId, clear: true }, upsert('scene'));

  // Aura um Ada. Beim Setzen hat sich der Bogen geschlossen.
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  await player
    .getByTestId('area-Geistige Wächter')
    .getByRole('button', { name: 'Aura an' })
    .click();
  await expect.poll(() => names('tokens', ada.id)).toEqual(['Geistige Wächter']);
  await expect.poll(() => names('scenes', sceneId!)).toEqual([]);

  await player.keyboard.press('Escape');
  if (process.env['AREA_SHOT']) await player.screenshot({ path: process.env['AREA_SHOT'] });

  // Ork läuft hinein: Rettungswurf im Protokoll, Schaden abgezogen.
  await act({ type: 'token.move', id: orc.id, x: 200, y: 200 }, (m) => m.type === 'message');
  await player.getByRole('tab', { name: /Protokoll/ }).click();
  await expect(player.getByText('Geistige Wächter: Ork').first()).toBeVisible();
  await expect(player.getByTestId('save-auto').first()).toBeVisible();

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
