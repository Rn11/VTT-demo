import type { Locator } from '@playwright/test';
import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Beute auf der Karte: Die SL legt
 * eine Truhe an und gibt sie frei, der Spieler nimmt in seinen Bogen und in die Gruppenkasse.
 * Ein NSC wird samt Bogen-Inhalt zur Beute.
 */

type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );
type Pile = { title: string; state: string; x: number; y: number; coins: number };
type View = {
  scenes: Record<string, { loot?: Pile[] }>;
  characters: Record<string, { name: string; values: Record<string, unknown>; items: object[] }>;
  party: { coins: number; items: { name: string; qty: number }[] };
};
const view = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<View>;

const fighter = (name: string) => ({
  name,
  tokenId: null,
  characterId: null,
  hidden: false,
  initiative: 10,
});
const isCombat = (m: { type: string }) => m.type === 'combat';

test('Beute: SL gibt Truhe frei, Spieler nimmt; NSC wird Beute', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Beute', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const upsert = (kind: string) => (m: { type: string; [k: string]: unknown }) =>
    m.type === 'upsert' && m.kind === kind;
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    const s = await act({ type: 'scene.create', name: 'Gruft' }, upsert('scene'));
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  }
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  const sheet = async (name: string, ownerPlayerId: string | null) => {
    const m = await act(
      { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId },
      upsert('character'),
    );
    return (m.item as { id: string }).id;
  };
  await sheet('Ada', snapshot.players.find((p) => p.name === 'Alex')!.id);
  const bandit = await sheet('Bandit', null);
  await act(
    { type: 'character.update', id: bandit, values: { gold: 9 } },
    (m) => upsert('character')(m) && JSON.stringify(m).includes('"gold":9'),
  );
  const tok = await act(
    {
      type: 'token.create',
      sceneId,
      name: 'Bandit',
      assetId: null,
      color: '#aa3333',
      x: 500,
      y: 300,
      size: 1,
      hidden: false,
      ownerPlayerId: null,
    },
    upsert('token'),
  );
  const tokenId = (tok.item as { id: string }).id;
  await act({ type: 'token.update', id: tokenId, characterId: bandit }, upsert('token'));

  await act(
    { type: 'table.create', name: 'Fund', rows: ['Zauberstab der Feuerbälle'] },
    (m) => m.type === 'upsert',
  );

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const loot = async (page: Page) => (await view(page)).scenes[sceneId]?.loot ?? [];
  const clickPile = async (page: Page, p: Pile) => {
    const at = await toPage(page, p.x, p.y);
    await page.mouse.click(at.x, at.y);
  };

  // Truhe per Werkzeug anlegen, füllen, freigeben.
  await gm.getByRole('button', { name: 'Beute ablegen', exact: true }).click();
  const at = await toPage(gm, 300, 300);
  await gm.mouse.click(at.x, at.y);
  const panel = gm.getByTestId('loot-panel');
  await panel.getByLabel('Name (z. B. Truhe)').fill('Eisentruhe');
  await panel.getByLabel('Münzen').fill('50');
  await panel.getByRole('button', { name: '+ Gegenstand' }).click();
  await panel.getByLabel('Gegenstand', { exact: true }).fill('Heiltrank');
  await panel.getByLabel('Anzahl').fill('2');
  await panel.getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(async () => (await loot(gm)).map((p) => p.title)).toEqual(['Eisentruhe']);
  expect(await loot(player)).toEqual([]);
  await gm.keyboard.press('Escape');
  await clickPile(gm, (await loot(gm))[0]!);
  // Esc schließt die Beute wieder.
  await expect(panel).toBeVisible();
  await gm.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await clickPile(gm, (await loot(gm))[0]!);
  await panel.getByLabel('Für Spieler').selectOption('open');
  await panel.getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(async () => (await loot(player)).length).toBe(1);

  // Spieler: ein Heiltrank in den Bogen, der Rest an die Gruppe.
  await clickPile(player, (await loot(player))[0]!);
  const mine = player.getByTestId('loot-panel');
  await expect(mine).toContainText('Heiltrank');
  await mine.getByRole('button', { name: 'Heiltrank: 1 nehmen' }).click();
  await expect
    .poll(async () => Object.values((await view(player)).characters)[0]!.items)
    .toEqual([expect.objectContaining({ name: 'Heiltrank', qty: 1 })]);
  await mine.getByLabel('Für').selectOption('party');
  await mine.getByRole('button', { name: 'Alles nehmen' }).click();
  await expect(mine).toContainText('Leer.');
  expect((await view(player)).party).toMatchObject({
    coins: 50,
    items: [{ name: 'Heiltrank', qty: 1 }],
  });

  // Besiegter NSC: Münzen aus dem Bogen, erst verborgen.
  await gm.getByRole('tab', { name: 'Szene' }).click();
  await gm.evaluate(
    (id) =>
      (window as unknown as { __vtt: { getState(): { selectToken(id: string): void } } }).__vtt
        .getState()
        .selectToken(id),
    tokenId,
  );
  await gm.getByRole('button', { name: 'Als Beute ablegen' }).click();
  await expect(panel.getByLabel('Münzen')).toHaveValue('9');
  // Beutetabelle: Der magische Gegenstand bringt Ladungen, SG und Einstimmung mit.
  await panel.getByLabel('Aus Tabelle würfeln').selectOption({ label: 'Fund' });
  await panel.getByRole('button', { name: 'Würfeln' }).click();
  await expect(panel.getByTestId('loot-row')).toHaveCount(1);
  await panel.getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(async () => (await loot(gm)).length).toBe(2);
  expect((await loot(gm))[1]).toMatchObject({ title: 'Bandit', state: 'hidden', coins: 9 });
  expect(await loot(player)).toHaveLength(1);
  const body = (await loot(gm))[1]! as Pile & { id: string };
  await act({ type: 'loot.set', sceneId, id: body.id, state: 'open' }, (m) => m.type === 'upsert');
  await expect.poll(async () => (await loot(player)).length).toBe(2);
  await player.keyboard.press('Escape');
  await clickPile(player, (await loot(player))[1]!);
  await mine.getByRole('button', { name: 'Zauberstab der Feuerbälle: Nehmen' }).click();
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const wand = player
    .locator('.sheet-item')
    .filter({ has: player.getByTestId('spell-Zauberstab der Feuerbälle') });
  await expect(wand.getByLabel('Nutzungen übrig')).toHaveValue('7');
  await expect(wand.getByTestId('spell-stats')).toContainText('15');
  await wand.getByRole('button', { name: 'Einmal benutzen: Zauberstab der Feuerbälle' }).click();
  await expect(wand.getByLabel('Nutzungen übrig')).toHaveValue('6');
  await wand
    .getByRole('button', { name: 'Einstimmen (Boni wirken): Zauberstab der Feuerbälle' })
    .click();
  await expect(player.getByTestId('attune-count')).toContainText('1');
  if (process.env.SHOT) await wand.screenshot({ path: process.env.SHOT });

  // Im Kampf mit offener Makroleiste verdeckt nichts die Knöpfe der anderen Fenster.
  await act({ type: 'combat.add', entries: [fighter('Bandit'), fighter('Ada')] }, isCombat);
  await act({ type: 'combat.start' }, isCombat);
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await gm.getByRole('button', { name: 'Makroleiste', exact: true }).click();
  const chip = gm.getByTestId('selected-token-chip');
  await expect(chip).toBeVisible();
  const box = async (l: Locator) => (await l.boundingBox())!;
  const chipBox = await box(chip);
  expect(chipBox.y + chipBox.height).toBeLessThanOrEqual(
    (await box(gm.getByTestId('macro-bar'))).y,
  );
  await clickPile(gm, (await loot(gm))[0]!);
  await expect(panel).toBeVisible();
  const turnBar = await box(gm.locator('.initiative-bar'));
  await expect
    .poll(async () => (await box(panel)).y)
    .toBeGreaterThanOrEqual(turnBar.y + turnBar.height);

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
