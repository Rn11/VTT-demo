import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Heilung mit Ziel (#202): Trank auf
 * die ausgewählte Mitspielerfigur würfeln und am Handy (390 px) mit einem Klick anwenden. Danach
 * „Heilung“ mit festem Wert auf dieselbe, zu weit entfernte Figur: Hinweis, aber keine Sperre.
 */

const PHONE = { width: 390, height: 844 };
/** Mehr als jede Feldgröße neuer Szenen: 20 Felder liegen sicher außerhalb von 18 m. */
const GRID = 70;

type View = {
  tokens: Record<string, { hp: number | null }>;
  selectToken(id: string | null): void;
};
type Vtt = { __vtt: { getState(): View } };
const hpOf = (page: Page, id: string) =>
  page.evaluate((x) => (window as unknown as Vtt).__vtt.getState().tokens[x]?.hp ?? null, id);
const select = (page: Page, id: string) =>
  page.evaluate((x) => (window as unknown as Vtt).__vtt.getState().selectToken(x), id);

test('Heiltrank auf eine andere Figur anwenden', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Heilung', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: PHONE });
  for (const [ctx, name] of [
    [pCtx, 'Alex'],
    [await browser.newContext(), 'Bea'],
  ] as const) {
    const join = await ctx.request.post(`/api/join/${adv.inviteToken}`, { data: { name } });
    expect(join.ok()).toBe(true);
  }

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const player = (name: string) => snapshot.players.find((p) => p.name === name)!.id;
  const upsert = (kind: string) => (m: Msg) => m.type === 'upsert' && m.kind === kind;
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    const s = await act({ type: 'scene.create', name: 'Lager' }, upsert('scene'));
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, upsert('adventure'));
  }
  const made = await act(
    { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: player('Alex') },
    upsert('character'),
  );
  const potion = {
    kind: 'item',
    name: 'Heiltrank',
    qty: 1,
    note: 'Heilt 2W4+2 TP.',
    roll: '2d4+2',
    uses: null,
    usesMax: null,
  };
  const { id: ada } = made.item as { id: string };
  const heal = {
    ...potion,
    kind: 'ability',
    name: 'Heilung',
    note: 'Grad 6 · Hervorrufung · 18 m – Heilt 30 TP (+10 je höherem Grad).',
    roll: '',
  };
  const mass = {
    ...heal,
    name: 'Massen-Heilung',
    note: 'Grad 9 · Hervorrufung · 90 m – Verteilt bis zu 700 TP auf beliebig viele Kreaturen.',
  };
  await act(
    {
      type: 'character.update',
      id: ada,
      items: [potion, heal, mass],
      values: { hp: 10, hpMax: 50 },
    },
    upsert('character'),
  );
  const token = await act(
    {
      type: 'token.create',
      sceneId,
      name: 'Bo',
      assetId: null,
      color: '#3355aa',
      x: 250,
      y: 200,
      size: 1,
      hidden: false,
      ownerPlayerId: player('Bea'),
    },
    upsert('token'),
  );
  const { id: bo } = token.item as { id: string };
  const own = await act(
    {
      type: 'token.create',
      sceneId,
      name: 'Ada',
      assetId: null,
      color: '#aa5533',
      x: 250 + 20 * GRID,
      y: 200,
      size: 1,
      hidden: false,
      ownerPlayerId: player('Alex'),
    },
    upsert('token'),
  );
  const { id: adaToken } = own.item as { id: string };
  await act({ type: 'token.update', id: adaToken, characterId: ada }, upsert('token'));
  await act({ type: 'token.update', id: bo, hp: 5, hpMax: 40, hpVisible: true }, upsert('token'));

  const alex = await pCtx.newPage();
  await alex.goto(`/a/${adv.id}`);
  await expect.poll(() => hpOf(alex, bo)).toBe(5);
  await alex.getByRole('tab', { name: 'Protokoll' }).click();
  await select(alex, bo);
  const potionButton = alex.getByTestId('quick-heal').filter({ hasText: 'Heiltrank' });
  await expect(potionButton).toHaveAttribute('title', /Heilt Bo/);
  await potionButton.click();

  const log = alex.getByTestId('heal-log');
  await expect(log).toContainText('Bo');
  const apply = alex.getByTestId('heal-apply');
  await apply.scrollIntoViewIfNeeded();
  const box = (await apply.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
  if (process.env.SHOT) await alex.screenshot({ path: `${process.env.SHOT}-anwenden.png` });
  const amount = Number(/\d+/.exec((await apply.textContent())!)![0]);
  await apply.click();
  await expect(alex.getByTestId('heal-done')).toBeVisible();
  await expect(apply).toHaveCount(0);
  await expect.poll(() => hpOf(alex, bo)).toBe(5 + amount);
  if (process.env.SHOT) await alex.screenshot({ path: `${process.env.SHOT}-geheilt.png` });

  await act({ type: 'token.update', id: bo, hp: 5 }, upsert('token'));
  await alex
    .getByTestId('quick-heal')
    .filter({ hasText: /^\s*Heilung/ })
    .click();
  await expect(alex.getByTestId('heal-far').last()).toContainText('reicht 18 m');
  await expect(apply).toHaveText('Anwenden +30');
  if (process.env.SHOT) await alex.screenshot({ path: `${process.env.SHOT}-fest.png` });
  await apply.click();
  await expect.poll(() => hpOf(alex, bo)).toBe(35);

  // Vorrat (#211): Verbündete stehen von selbst da, „Bis voll“ füllt auf, ein Schritt im Protokoll.
  await act({ type: 'token.update', id: bo, hp: 5 }, upsert('token'));
  await alex.getByTestId('quick-heal').filter({ hasText: 'Massen-Heilung' }).click();
  const share = alex.getByTestId('heal-share');
  await expect(share.getByTestId('heal-share-row')).toHaveCount(2);
  await expect(share.getByTestId('heal-share-left')).toContainText('700 von 700');
  await share.getByTestId('heal-full').click();
  await expect(share.getByTestId('heal-share-left')).toContainText('625 von 700');
  await share.getByRole('textbox', { name: 'Punkte für Bo' }).fill('12');
  const give = share.getByTestId('heal-share-apply');
  await expect(give).toHaveText('Verteilen +52');
  await give.scrollIntoViewIfNeeded();
  const giveBox = (await give.boundingBox())!;
  expect(giveBox.x + giveBox.width).toBeLessThanOrEqual(PHONE.width);
  if (process.env.SHOT) await alex.screenshot({ path: `${process.env.SHOT}-verteilen.png` });
  await give.click();
  await expect.poll(() => hpOf(alex, bo)).toBe(17);
  await expect.poll(() => hpOf(alex, adaToken)).toBe(50);
  await expect(share.getByTestId('heal-done')).toHaveCount(2);

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
