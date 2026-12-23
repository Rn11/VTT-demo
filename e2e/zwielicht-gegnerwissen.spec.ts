import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Was Spieler über Gegner wissen (#140):
 * Die SL verbirgt den Namen und gibt den Zustand frei; Spieler sehen „Unbekannt“ und keine LP.
 */

test('Spieler sehen Gegner nur, soweit die SL es freigibt', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Wissen', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const made = (await act(
    { type: 'scene.create', name: 'Gruft' },
    (m) => m.type === 'upsert' && m.kind === 'scene',
  )) as unknown as { item: { id: string; mapWidth: number; mapHeight: number; gridSize: number } };
  const scene = made.item;
  const { item: tok } = (await act(
    {
      type: 'token.create',
      sceneId: scene.id,
      name: 'Vampir',
      assetId: null,
      color: '#8a2020',
      x: scene.mapWidth / 2,
      y: scene.mapHeight / 2,
      size: 2,
      hidden: false,
      ownerPlayerId: null,
    },
    (m) => m.type === 'upsert' && m.kind === 'token',
  )) as unknown as { item: { id: string } };
  const updated = (hp: number) => (m: { type: string; item?: unknown }) =>
    m.type === 'upsert' && (m.item as { hp?: number }).hp === hp;
  await act({ type: 'token.update', id: tok.id, hp: 10, hpMax: 10 }, updated(10));
  await act(
    {
      type: 'combat.add',
      entries: [{ name: 'Vampir', tokenId: tok.id, characterId: null, hidden: false }],
    },
    (m) => m.type === 'combat',
  );
  await act(
    { type: 'combat.start' },
    (m) => m.type === 'combat' && (m.state as { active: boolean }).active,
  );

  const pCtx = await browser.newContext();
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  const bar = player.locator('.initiative-bar');
  await expect(bar).toContainText('Vampir');

  // Die Karte liegt neben der Werkzeugleiste, ihre Mitte also nicht in der Mitte der Fläche.
  const clickMiddle = async (page: Page) => {
    await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
    const at = await page.evaluate(
      ([x, y]) =>
        (
          window as unknown as {
            __vttMap: { worldToPage(x: number, y: number): { x: number; y: number } };
          }
        ).__vttMap.worldToPage(x!, y!),
      [scene.mapWidth / 2, scene.mapHeight / 2],
    );
    await page.mouse.click(at.x, at.y);
  };

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Szene' }).click();
  await clickMiddle(gm);
  const known = gm.getByTestId('token-knowledge');
  await known.getByRole('checkbox', { name: 'Name', exact: true }).click();
  await known.getByRole('checkbox', { name: 'Zustand (statt LP)' }).click();
  await expect(bar).toContainText('Unbekannt');
  await expect(bar).not.toContainText('Vampir');
  await expect(bar.getByRole('img', { name: 'unverletzt' })).toBeVisible();

  await act({ type: 'token.update', id: tok.id, hp: 4 }, updated(4));
  await expect(bar.getByRole('img', { name: 'schwer verletzt' })).toBeVisible();
  await clickMiddle(player);
  await expect(player.getByTestId('known-facts')).toHaveText('schwer verletzt');
  await expect(player.getByTestId('selected-token-chip')).toContainText('Unbekannt');
  await player.screenshot({ path: test.info().outputPath('spieler.png') });
  await gm.screenshot({ path: test.info().outputPath('sl.png') });

  await known.getByRole('checkbox', { name: 'Name', exact: true }).click();
  await expect(bar).toContainText('Vampir');
  ws.close();
  await Promise.all([gmCtx.close(), pCtx.close()]);
});
