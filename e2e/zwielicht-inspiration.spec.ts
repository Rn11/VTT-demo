import { expect, test, type Locator, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Inspiration (#136): Die SL vergibt
 * sie in der Gruppenübersicht, der Spieler würfelt damit seine Probe neu – beides am Handy (390 px).
 */

const PHONE = { width: 390, height: 844 };

async function fits(button: Locator) {
  await button.scrollIntoViewIfNeeded();
  const box = (await button.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
}
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
};

test('Inspiration vergeben und Probe neu würfeln', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: PHONE });
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Inspiration', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: PHONE });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const ownerPlayerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const made = await act(
    { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId },
    (m: Msg) => m.type === 'upsert' && m.kind === 'character',
  );
  const ada = (made.item as { id: string }).id;

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Gruppe' }).click();
  const grant = gm.getByTestId('party-luck');
  await expect(grant).toHaveAttribute('aria-pressed', 'false');
  await fits(grant);
  await grant.click();
  await expect(grant).toHaveAttribute('aria-pressed', 'true');
  await shot(gm, 'gruppe');

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Gruppe' }).click();
  await expect(player.getByTestId('party-luck')).toContainText('Inspiration');
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.getByText('Ada erhält Inspiration.')).toBeVisible();
  await act(
    { type: 'check.request', field: 'perception', characterIds: [ada], dc: 15 },
    (m: Msg) => m.type === 'message',
  );
  await player.getByTestId('check-roll').click();
  const again = player.getByTestId('luck-reroll');
  await expect(again).toContainText('Inspiration: neu würfeln');
  await fits(again);
  await shot(player, 'angebot');
  await again.click();
  await expect(player.getByTestId('luck-used')).toBeVisible();
  await expect(again).toHaveCount(0);
  // Zwei W20 am Eintrag, die Marke ist verbraucht.
  await expect(player.getByTestId('check-target').locator('.rolled-die')).toHaveCount(2);
  await expect(grant).toHaveAttribute('aria-pressed', 'false');
  await shot(player, 'eingesetzt');

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});

test('Bardische Inspiration geben und zur Probe addieren', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: PHONE });
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Bardin', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const join = async (name: string) => {
    const ctx = await browser.newContext({ viewport: PHONE });
    const res = await ctx.request.post(`/api/join/${adv.inviteToken}`, { data: { name } });
    expect(res.ok()).toBe(true);
    return ctx;
  };
  const alexCtx = await join('Alex');
  const beaCtx = await join('Bea');
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const make = async (name: string, player: string, cls: string) => {
    const ownerPlayerId = snapshot.players.find((p) => p.name === player)!.id;
    const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';
    const made = await act(
      { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId },
      isSheet,
    );
    const { id } = made.item as { id: string };
    await act({ type: 'character.update', id, values: { class: cls } }, isSheet);
    return id;
  };
  const ada = await make('Ada', 'Alex', 'Kämpferin 1');
  await make('Lia', 'Bea', 'Bardin 5');

  const bea = await beaCtx.newPage();
  await bea.goto(`/a/${adv.id}`);
  await bea.getByRole('tab', { name: 'Gruppe' }).click();
  const give = bea.getByTestId('bardic-give');
  await expect(give).toHaveCount(1);
  await expect(give).toContainText('Inspirieren (W8)');
  await fits(give);
  await shot(bea, 'barde-geben');
  await give.click();
  await expect(bea.getByTestId('party-bardic')).toContainText('+W8');

  const alex = await alexCtx.newPage();
  await alex.goto(`/a/${adv.id}`);
  await alex.getByRole('tab', { name: 'Protokoll' }).click();
  await act(
    { type: 'check.request', field: 'perception', characterIds: [ada], dc: 15 },
    (m: Msg) => m.type === 'message',
  );
  await alex.getByTestId('check-roll').click();
  const add = alex.getByTestId('bardic-add');
  await expect(add).toContainText('+W8');
  await fits(add);
  await shot(alex, 'barde-angebot');
  await add.click();
  await expect(alex.getByTestId('luck-used')).toContainText('Bardische Inspiration');
  await expect(add).toHaveCount(0);
  await expect(alex.getByTestId('check-target').locator('.rolled-die')).toHaveCount(2);
  await expect(bea.getByTestId('party-bardic')).toHaveCount(0);
  await shot(alex, 'barde-eingesetzt');

  ws.close();
  for (const ctx of [gmCtx, alexCtx, beaCtx]) await ctx.close();
});
