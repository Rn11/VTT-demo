import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';
import { coveredTools, overlapping } from './covered-tools';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Handy: Das Feld der gewählten Figur
 * ist eine Zeile hoch, aufgeklappt höchstens die halbe Karte, und jeder Knopf bleibt erreichbar.
 */

const CELL = 70;
const PHONES = [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
];
const MAX_CLOSED_HEIGHT = 50;
const MAX_OPEN_SHARE = 0.5;
const MIN_NAME_WIDTH = 40;

type Store = { __vtt: { getState(): { selectTokens(ids: string[]): void } } };
const select = (page: Page, ids: string[]) =>
  page.evaluate((x) => (window as unknown as Store).__vtt.getState().selectTokens(x), ids);
const height = async (page: Page, selector: string) =>
  (await page.locator(selector).boundingBox())!.height;

test('Feld der gewählten Figur lässt am Handy die Karte frei', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({
    viewport: PHONES[0]!,
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Handyfigur', samples: false } })
  ).json()) as { adventure: { id: string; inviteToken: string } };
  const built = await ctx.request.post(`/api/adventures/${adv.id}/maps`, {
    data: {
      name: 'Halle',
      layout: { v: 1, w: 16, h: 16, tiles: 'f'.repeat(16 * 16), doors: [], props: [], seed: 1 },
    },
  });
  const { sceneId } = (await built.json()) as { sceneId: string };
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const upsert = (m: { type: string }) => m.type === 'upsert';
  await act({ type: 'scene.activate', id: sceneId }, upsert);
  const place = async (name: string, x: number) => {
    const res = await act(
      {
        type: 'token.create',
        sceneId,
        name,
        assetId: null,
        color: '#3366aa',
        x: x * CELL,
        y: 5.5 * CELL,
        size: 1,
        hidden: false,
        ownerPlayerId: null,
      },
      upsert,
    );
    const { id } = res.item as { id: string };
    await act({ type: 'token.update', id, hp: 20, hpMax: 20 }, upsert);
    return id;
  };
  const guard = await place('Hauptmann der Stadtwache von Tiefwasser', 5.5);
  const rat = await place('Ratte', 8.5);

  const gm = await ctx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect(gm.locator('.scene-curtain')).toHaveCount(0);
  const chip = gm.getByTestId('selected-token-chip');
  const toggle = gm.getByTestId('token-tools-toggle');

  for (const phone of PHONES) {
    await gm.setViewportSize(phone);
    await select(gm, [guard]);
    // Zugeklappt: eine Zeile, langer Name wird gekürzt.
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await gm.screenshot({ path: `test-results/handyfigur-${phone.width}-zu.png` });
    expect(await height(gm, '.selected-token-chip')).toBeLessThanOrEqual(MAX_CLOSED_HEIGHT);
    await expect(chip.getByRole('button', { name: 'Bearbeiten' })).toBeInViewport({ ratio: 1 });
    expect(await coveredTools(gm)).toEqual([]);

    // Aufgeklappt: höchstens die halbe Karte, jeder Knopf per Rollen bedienbar.
    await toggle.tap();
    await gm.screenshot({ path: `test-results/handyfigur-${phone.width}-auf.png` });
    expect(await height(gm, '.selected-token-chip')).toBeLessThanOrEqual(
      (await height(gm, '.map')) * MAX_OPEN_SHARE,
    );
    expect(await chip.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    for (const button of await chip.locator('button:enabled, input, select').all())
      await button.click({ trial: true });

    // Andere Figur: Feld bleibt offen, Schaden trifft sie.
    await select(gm, [rat]);
    await expect(chip).toContainText('Ratte');
    await chip.getByRole('textbox', { name: 'Betrag' }).fill('3');
    await chip.getByTestId('hp-damage').tap();
    await expect(chip.getByRole('textbox', { name: 'Betrag' })).toBeVisible();
    await toggle.tap();
    await expect(chip.getByTestId('hp-quick')).toHaveCount(0);
  }
  const hp = await gm.evaluate(
    (id) =>
      (
        window as unknown as {
          __vtt: { getState(): { tokens: Record<string, { hp: number }> } };
        }
      ).__vtt.getState().tokens[id]!.hp,
    rat,
  );
  expect(hp).toBe(20 - 3 * PHONES.length);

  // Kampf mit offener Makroleiste und legendären Aktionen: Zugeklappt verdeckt das Feld weiterhin nichts.
  const entries = [guard, rat].map((tokenId, i) => ({
    name: i ? 'Ratte' : 'Hauptmann',
    tokenId,
    characterId: null,
    hidden: false,
    initiative: 20 - i,
  }));
  await act({ type: 'combat.add', entries }, (m) => m.type === 'combat');
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');
  const macro = { kind: 'command', label: 'Angriff', text: '/r 1W20+5 Angriff' };
  await act({ type: 'macro.set', slot: 0, macro }, (m) => m.type === 'macros');
  await expect(gm.getByTestId('macro-slot').first()).toBeVisible();
  for (const phone of PHONES) {
    await gm.setViewportSize(phone);
    await gm.screenshot({ path: `test-results/handyfigur-${phone.width}-kampf.png` });
    expect(await coveredTools(gm)).toEqual([]);
    await toggle.click({ trial: true });
  }
  const dragon = (
    await act(
      {
        type: 'compendium.spawn',
        entryId: 'srd-m-adult-red-dragon',
        sceneId,
        x: 7.5 * CELL,
        y: 9.5 * CELL,
        hidden: false,
        assetId: null,
      },
      (m) => m.type === 'upsert' && m.kind === 'token',
    )
  ).item as { id: string; characterId: string };
  const boss = {
    name: 'Drache',
    tokenId: dragon.id,
    characterId: dragon.characterId,
    hidden: false,
    initiative: 5,
  };
  await act({ type: 'combat.add', entries: [boss] }, (m) => m.type === 'combat');
  await expect(gm.getByTestId('legendary')).toBeVisible();
  // Mit Stockwerken: Gegnerzug, legendäre Aktionen, Stockwerke und Werkzeuge liegen nebeneinander.
  const floor = { type: 'floor.add', sceneId, where: 'above', name: 'Galerie' };
  await act(floor, (m) => m.type === 'upsert' && m.kind === 'scene');
  await expect(gm.getByTestId('floor-bar')).toBeVisible();
  await expect(gm.locator('.monster-turn')).toBeVisible();
  const macros = gm.getByRole('button', { name: 'Makroleiste', exact: true });
  for (const state of ['offen', 'zu']) {
    for (const phone of PHONES) {
      await gm.setViewportSize(phone);
      await gm.screenshot({ path: `test-results/handyfigur-${phone.width}-drache-${state}.png` });
      expect(
        await overlapping(gm, [
          '.initiative-bar',
          '.monster-turn',
          '.legendary-bar',
          '.floor-bar',
          '.clocks-bar',
          '.map-rail',
        ]),
      ).toEqual([]);
      expect(await coveredTools(gm)).toEqual([]);
      await toggle.click({ trial: true });
      const [bar, box] = await Promise.all([
        gm.getByTestId('legendary').boundingBox(),
        chip.boundingBox(),
      ]);
      expect(
        box!.y + box!.height <= bar!.y || box!.y >= bar!.y + bar!.height,
        `Feld neben den legendären Aktionen (${phone.width}, Makros ${state})`,
      ).toBe(true);
    }
    if (state === 'offen') await macros.click();
  }

  // Spieler mit offener Makroleiste: Das Ziel bleibt lesbar, ohne Schalter.
  const playerCtx = await browser.newContext({
    viewport: PHONES[1]!,
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await playerCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Mira' } });
  const player = await playerCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('button', { name: 'Makroleiste', exact: true }).click();
  await expect(player.locator('.macro-slots')).toBeVisible();
  await expect(player.locator('.initiative-bar.compact')).toBeVisible();
  await select(player, [rat]);
  const target = player.getByTestId('selected-token-chip').locator('.grow');
  await expect(target).toContainText('🎯');
  expect((await target.boundingBox())!.width).toBeGreaterThan(MIN_NAME_WIDTH);
  await expect(player.getByTestId('token-tools-toggle')).toHaveCount(0);
  await player.screenshot({ path: 'test-results/handyfigur-spieler.png' });
  await playerCtx.close();

  // Am Rechner: alles sofort offen, kein Schalter.
  await gm.setViewportSize({ width: 1200, height: 800 });
  await expect(toggle).toHaveCount(0);
  await expect(chip.getByTestId('hp-quick')).toBeVisible();

  ws.close();
  await ctx.close();
});
