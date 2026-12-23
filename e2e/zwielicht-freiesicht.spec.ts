import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';
import { coveredTools, overlapping } from './covered-tools';

/*
 * Freie Sicht der SL am Laptop: Gegnerzug und Zugleiste verdecken weder Uhr noch Werkzeuge,
 * beide klappen ein (und bleiben es nach dem Neuladen); Angriff und „nur Schaden“ sind beschriftet.
 */

const LAPTOP = { width: 1366, height: 768 };
const HEROES = ['Alrik', 'Brunhild von der Aue', 'Cem', 'Dorothea'];

test('Freie Sicht: Zugleiste und Gegnerzug weichen aus und klappen ein', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ viewport: LAPTOP });
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Freie Sicht', samples: false } })
  ).json()) as { adventure: { id: string } };
  const layout = { v: 1, w: 20, h: 14, tiles: 'f'.repeat(280), doors: [], props: [], seed: 1 };
  const map = await ctx.request.post(`/api/adventures/${adv.id}/maps`, {
    data: { name: 'Halle', layout },
  });
  const { sceneId } = (await map.json()) as { sceneId: string };
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  for (const name of ['Das Rad erwacht', 'Verstärkung'])
    await act(
      { type: 'clock.create', name, segments: 6, visible: true, playersCanEdit: false },
      (m) => m.type === 'upsert' && m.kind === 'clock',
    );
  const isToken = (m: Msg) => m.type === 'upsert' && m.kind === 'token';
  type Tok = { id: string; characterId: string | null; name: string };
  const heroes: Tok[] = [];
  for (const [i, name] of HEROES.entries()) {
    const hero = { type: 'token.create', sceneId, name, assetId: null, color: '#3366aa' };
    const at = { x: 385 + i * 70, y: 735, size: 1, hidden: false, ownerPlayerId: null };
    heroes.push((await act({ ...hero, ...at }, isToken)).item as Tok);
  }
  const captain = (
    await act(
      {
        type: 'compendium.spawn',
        entryId: 'srd-m-bandit-captain',
        sceneId,
        x: 735,
        y: 245,
        hidden: false,
        assetId: null,
      },
      isToken,
    )
  ).item as Tok;
  await act(
    {
      type: 'combat.add',
      entries: [captain, ...heroes].map((tok, i) => ({
        name: tok.name,
        tokenId: tok.id,
        characterId: tok.characterId,
        hidden: false,
        initiative: 20 - i,
      })),
    },
    (m) => m.type === 'combat',
  );
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');
  ws.close();

  const gm = await ctx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const turn = gm.locator('.monster-turn');
  const bar = gm.locator('.initiative-bar');
  await expect(turn).toBeVisible();
  await expect(gm.locator('.scene-curtain')).toHaveCount(0);
  const parts = ['.clocks-bar', '.initiative-bar', '.monster-turn'];
  expect(await coveredTools(gm)).toEqual([]);
  await expect.poll(() => overlapping(gm, parts)).toEqual([]);

  // Ohne Ziel steht nur der Schaden beschriftet da, mit Ziel auch der Angriff.
  const sabre = turn.locator('.quick-pair').filter({ hasText: 'Krummsäbel' });
  await expect(sabre.getByRole('button')).toHaveCount(2);
  await expect(
    sabre.getByRole('button', { name: 'Krummsäbel ⚔ nur Schaden', exact: true }),
  ).toBeVisible();
  const foe = await gm.evaluate((id) => {
    const map = (
      window as unknown as {
        __vttMap: {
          worldToPage(x: number, y: number): { x: number; y: number };
          tokens: Map<string, { root: { x: number; y: number } }>;
        };
      }
    ).__vttMap;
    const { x, y } = map.tokens.get(id)!.root;
    return map.worldToPage(x, y);
  }, heroes[0]!.id);
  await gm.mouse.click(foe.x, foe.y);
  await expect(turn.getByTestId('attack-target')).toContainText('Ziel: Alrik');
  await expect(
    sabre.getByRole('button', { name: 'Krummsäbel 🎯 Angriff', exact: true }),
  ).toBeVisible();
  // Freie Eingabe liegt am Laptop hinter „Formel“; das Feld lässt die gewählte Figur frei.
  await expect(turn.getByLabel('Würfelausdruck')).toHaveCount(0);
  await turn.getByRole('button', { name: /^Formel/ }).click();
  await expect(turn.getByRole('button', { name: 'W20' })).toBeVisible();
  const free = [...parts, '.selected-token-chip', '.map-rail'];
  await expect.poll(() => overlapping(gm, free)).toEqual([]);
  await gm.screenshot({ path: 'test-results/freiesicht-formel.png' });
  await turn.getByRole('button', { name: /^Formel/ }).click();
  await gm.screenshot({ path: 'test-results/freiesicht-offen.png' });
  await expect.poll(() => overlapping(gm, free)).toEqual([]);

  // Offene Makroleiste: Die Karte der gewählten Figur rückt hoch, der Gegnerzug mit ihr.
  const macros = gm.locator('.macro-toggle[aria-expanded]');
  await macros.click();
  await expect(gm.locator('.macro-slots')).toBeVisible();
  await expect
    .poll(() => overlapping(gm, ['.monster-turn', '.selected-token-chip', '.macro-slots']))
    .toEqual([]);
  await gm.screenshot({ path: 'test-results/freiesicht-makros.png' });
  await macros.click();
  await expect(gm.locator('.macro-slots')).toHaveCount(0);

  // Eine offene Kartennotiz steht rechts: Der Gegnerzug rückt nach links neben die Werkzeuge.
  type PinState = { openPin(pin: { x: number; y: number } | null): void };
  const openPin = (pin: { x: number; y: number } | null) =>
    gm.evaluate(
      (at) =>
        (window as unknown as { __vtt: { getState(): PinState } }).__vtt.getState().openPin(at),
      pin,
    );
  await openPin({ x: 735, y: 735 });
  await expect(gm.locator('.pin-panel')).toBeVisible();
  await expect.poll(() => overlapping(gm, [...parts, '.pin-panel', '.map-rail'])).toEqual([]);
  await gm.screenshot({ path: 'test-results/freiesicht-notiz.png' });
  await openPin(null);

  // Beides einklappen: nur noch Figur am Zug und „Nächster Zug“; so bleibt es nach dem Neuladen.
  await turn.getByRole('button', { name: 'Einklappen' }).click();
  await bar.getByRole('button', { name: 'Zugleiste einklappen' }).click();
  await gm.reload();
  await expect(turn).toHaveClass(/collapsed/);
  await expect(bar).toContainText('Banditenhauptmann');
  await expect(bar).not.toContainText('Alrik');
  await expect(gm.locator('.scene-curtain')).toHaveCount(0);
  await gm.screenshot({ path: 'test-results/freiesicht-zu.png' });
  await bar.getByRole('button', { name: /Nächster Zug/ }).click();
  await expect(bar).toContainText('Alrik');
  await bar.getByRole('button', { name: 'Ganze Reihenfolge zeigen' }).click();
  await expect(bar).toContainText('Dorothea');
  await ctx.close();
});
