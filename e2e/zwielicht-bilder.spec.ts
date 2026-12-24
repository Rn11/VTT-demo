import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Figur mit mehreren Bildern: SL legt
 * im Reiter „Szene“ eins an, der Besitzer schaltet im Kartenmenü um, die Mitspielerin sieht nur das Ergebnis.
 */

type Tok = { id: string; name: string; size: number; looks?: { list: unknown[] } };
const tokens = (page: Page) =>
  page.evaluate(() => {
    const store = (window as unknown as { __vtt: { getState(): { tokens: object } } }).__vtt;
    return Object.values(store.getState().tokens);
  }) as Promise<Tok[]>;
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) =>
      (
        window as unknown as {
          __vttMap: { worldToPage(x: number, y: number): { x: number; y: number } };
        }
      ).__vttMap.worldToPage(px!, py!),
    [x, y],
  );

test('Figur mit mehreren Bildern: SL legt an, Besitzer schaltet um, andere erfahren nichts', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Masken', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const join = async (name: string) => {
    const ctx = await browser.newContext();
    const r = await ctx.request.post(`/api/join/${adv.inviteToken}`, { data: { name } });
    expect(r.ok()).toBe(true);
    return ctx;
  };
  const [alexCtx, beaCtx] = [await join('Alex'), await join('Bea')];
  const { ws, act, snapshot } = await gmSocket(gmCtx, baseURL!, adv.id);
  const alex = snapshot.players.find((p) => p.name === 'Alex')!;
  const made = await act({ type: 'scene.create', name: 'Ball' }, (m) => m.type === 'upsert');
  const { id: sceneId, gridSize: g } = made.item as { id: string; gridSize: number };
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  const [x, y] = [4.5 * g, 4.5 * g];
  await act(
    {
      ...{ type: 'token.create', sceneId, name: 'Ada', assetId: null, color: '#aa3333', x, y },
      ...{ size: 1, hidden: false, ownerPlayerId: alex.id },
    },
    (m) => m.type === 'upsert' && m.kind === 'token',
  );
  ws.close();

  const openTable = async (ctx: typeof gmCtx) => {
    const page = await ctx.newPage();
    await page.goto(`/a/${adv.id}`);
    await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
    await expect.poll(async () => (await tokens(page)).length).toBe(1);
    return page;
  };
  const gm = await openTable(gmCtx);
  const player = await openTable(alexCtx);
  const other = await openTable(beaCtx);

  const at = await toPage(gm, x, y);
  await gm.mouse.click(at.x, at.y);
  await gm.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  const looks = gm.getByTestId('token-looks');
  await looks.getByRole('button', { name: '+ Bild' }).click();
  await looks.getByLabel('Bezeichnung').fill('Maske ab');
  await looks.getByLabel('Bezeichnung').press('Enter');
  await looks.getByLabel('Name').fill('Gräfin');
  await looks.getByLabel('Name').press('Enter');
  await looks.getByLabel('Größe').fill('2');
  await looks.getByLabel('Größe').press('Enter');

  // Besitzer: Rechtsklick auf die eigene Figur.
  await expect.poll(async () => (await tokens(player))[0]?.looks?.list.length).toBe(1);
  const spot = await toPage(player, x, y);
  await player.mouse.click(spot.x, spot.y, { button: 'right' });
  const menu = player.getByRole('menu', { name: 'Menü der Karte' });
  await menu.getByRole('menuitem', { name: 'Bild wechseln' }).click();
  await expect(menu.getByRole('menuitemradio', { name: 'Grundbild' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await menu.getByRole('menuitemradio', { name: 'Maske ab' }).click();
  await expect(menu).toBeHidden();

  await expect
    .poll(async () => (await tokens(other))[0])
    .toMatchObject({ name: 'Gräfin', size: 2 });
  expect((await tokens(other))[0]).not.toHaveProperty('looks');
  await other.mouse.click(spot.x, spot.y, { button: 'right' });
  await expect(other.getByRole('menuitem', { name: 'Signal setzen' })).toBeVisible();
  await expect(other.getByRole('menuitem', { name: 'Bild wechseln' })).toHaveCount(0);

  // SL sieht den Stand und schaltet zurück.
  await expect(looks.getByRole('button', { name: 'Gezeigt' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await looks.getByRole('button', { name: 'Zeigen' }).first().click();
  await expect.poll(async () => (await tokens(other))[0]).toMatchObject({ name: 'Ada', size: 1 });
  if (process.env.SHOT) await gm.screenshot({ path: process.env.SHOT });
});
