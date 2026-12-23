import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';
import { overlapping } from './covered-tools';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Kampf am Handy (#203): Beim Betreten
 * einer großen Szene steht die eigene Figur in der Mitte, ein Knopf führt zu ihr zurück, und der
 * Wurf aus dem Reiter „Kampf“ erscheint kurz über der Karte.
 */

const PHONES = [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
];
const CELL = 70;
/** Kleinste Feldgröße nach dem Sprung (px), abzüglich Rundung. */
const MIN_CELL = 43;

type Point = { x: number; y: number };
type Win = {
  __vtt: { getState(): { selectToken(id: string): void } };
  __vttMap: { center(): Point; worldToPage(x: number, y: number): Point };
};
const cell = (x: number, y: number): Point => ({ x: (x + 0.5) * CELL, y: (y + 0.5) * CELL });
const offCenter = (page: Page, p: Point) =>
  page.evaluate(({ x, y }) => {
    const c = (window as unknown as Win).__vttMap.center();
    return Math.hypot(c.x - x, c.y - y);
  }, p);
const cellSize = (page: Page) =>
  page.evaluate((n) => {
    const map = (window as unknown as Win).__vttMap;
    return map.worldToPage(n, 0).x - map.worldToPage(0, 0).x;
  }, CELL);

for (const phone of PHONES)
  test(`Kampf am Handy ${phone.width}×${phone.height}`, async ({ browser, baseURL }) => {
    const gmCtx = await browser.newContext();
    expect(await loginGm(gmCtx)).toBe(true);
    const { adventure: adv } = (await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Handykampf', samples: false } })
    ).json()) as { adventure: { id: string; inviteToken: string } };
    const build = async (name: string) => {
      const layout = {
        v: 1,
        w: 28,
        h: 22,
        tiles: 'f'.repeat(28 * 22),
        doors: [],
        props: [],
        seed: 1,
      };
      const res = await gmCtx.request.post(`/api/adventures/${adv.id}/maps`, {
        data: { name, layout },
      });
      return ((await res.json()) as { sceneId: string }).sceneId;
    };
    const hall = await build('Halle');
    const cellar = await build('Keller');
    const ctx = await browser.newContext({
      viewport: phone,
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    });
    await ctx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

    const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
    const alex = snapshot.players.find((p) => p.name === 'Alex')!.id;
    const upsert = (kind: string) => (m: Msg) => m.type === 'upsert' && m.kind === kind;
    const idOf = (m: Msg) => (m.item as { id: string }).id;
    await act({ type: 'scene.activate', id: hall }, upsert('adventure'));
    const ada = idOf(
      await act(
        { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alex },
        upsert('character'),
      ),
    );
    const bow = {
      kind: 'item',
      name: 'Langbogen',
      qty: 1,
      note: '',
      roll: '1d8',
      uses: null,
      usesMax: null,
      weapon: 'dex',
    };
    await act({ type: 'character.update', id: ada, items: [bow] }, upsert('character'));
    const place = async (sceneId: string, name: string, at: Point, characterId: string | null) => {
      const id = idOf(
        await act(
          {
            type: 'token.create',
            sceneId,
            name,
            assetId: null,
            color: '#3366aa',
            ...at,
            size: 1,
            hidden: false,
            ownerPlayerId: characterId ? alex : null,
          },
          upsert('token'),
        ),
      );
      if (characterId) await act({ type: 'token.update', id, characterId }, upsert('token'));
      return id;
    };
    const inHall = cell(22, 16);
    const inCellar = cell(6, 18);
    const hero = await place(hall, 'Ada', inHall, ada);
    await place(cellar, 'Ada', inCellar, ada);
    const goblin = await place(hall, 'Goblin', cell(24, 16), null);

    // Betreten: Karte steht auf der eigenen Figur, Felder sind groß genug zum Antippen.
    const page = await ctx.newPage();
    await page.goto(`/a/${adv.id}`);
    await page.waitForFunction(() => !!(window as unknown as Partial<Win>).__vttMap);
    await expect.poll(() => offCenter(page, inHall)).toBeLessThan(CELL / 2);
    expect(await cellSize(page)).toBeGreaterThan(MIN_CELL);

    // Weggeschoben: Der Knopf holt die Figur zurück.
    const map = (await page.getByTestId('map').boundingBox())!;
    const [x, y] = [map.x + map.width * 0.7, map.y + map.height * 0.35];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 160, y + 90, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => offCenter(page, inHall)).toBeGreaterThan(2 * CELL);
    const jump = page.getByRole('button', { name: 'Zu meiner Figur' });
    await jump.click();
    await expect.poll(() => offCenter(page, inHall)).toBeLessThan(CELL / 2);

    // Szenenwechsel: von selbst auf der Figur dort.
    await act({ type: 'scene.activate', id: cellar }, upsert('adventure'));
    await expect.poll(() => offCenter(page, inCellar)).toBeLessThan(CELL / 2);
    await act({ type: 'scene.activate', id: hall }, upsert('adventure'));
    await expect.poll(() => offCenter(page, inHall)).toBeLessThan(CELL / 2);

    // Kampf: Wurf aus dem Reiter erscheint über der Karte, Antippen öffnet das Protokoll.
    const entry = {
      name: 'Ada',
      tokenId: hero,
      characterId: ada,
      hidden: false,
      initiative: 12,
    };
    const isCombat = (m: Msg) => m.type === 'combat';
    await act({ type: 'combat.add', entries: [entry] }, isCombat);
    await act({ type: 'combat.start' }, isCombat);
    await expect(jump).toBeInViewport({ ratio: 1 });
    await page.getByRole('tab', { name: /Kampf/ }).click();
    const note = page.getByTestId('roll-note').getByRole('button');
    await expect(note).toHaveCount(0);
    await page.evaluate(
      (id) => (window as unknown as Win).__vtt.getState().selectToken(id),
      goblin,
    );
    const attack = page.getByTestId('turn-rolls').getByRole('button').first();
    await attack.click();
    await expect(note).toContainText('Goblin');
    await expect(attack).toBeInViewport({ ratio: 1 });
    await expect(note).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `test-results/handykampf-${phone.height}.png` });
    // Nächste Runde: Die Aktion ist wieder frei.
    await act({ type: 'combat.next' }, isCombat);
    await page.evaluate(() => window.scrollTo(0, 0));
    // Auch von oben (Bogen, Makro) gewürfelt: über der Karte, unter der Kampfleiste.
    await attack.evaluate((b: HTMLElement) => b.click());
    await expect(page.locator('.roll-note-toast.over-map').getByRole('button')).toBeVisible();
    expect(await overlapping(page, ['.initiative-bar', '.roll-toast'])).toEqual([]);
    await page.screenshot({ path: `test-results/handykampf-karte-${phone.height}.png` });
    await note.click();
    await expect(note).toHaveCount(0);
    await expect(page.getByTestId('log-entry').last()).toBeInViewport();

    // Steht der Eintrag schon lesbar da, bleibt die Karte frei: fremde Würfe melden sich nie.
    await act(
      { type: 'dice.roll', expression: '1d6', hidden: false, as: null },
      (m) => m.type === 'message',
    );
    await expect(note).toHaveCount(0);

    ws.close();
  });
