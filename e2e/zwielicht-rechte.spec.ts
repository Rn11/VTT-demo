import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Rechte und Zuschauer (#99): Die SL
 * nimmt Spielern Zeichnen und Würfeln; ein Bildschirm am Tisch schaut nur zu.
 */

test('Rechte der Spieler und Zuschauer', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Rechte', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  await act(
    { type: 'scene.create', name: 'Halle' },
    (m) => m.type === 'upsert' && m.kind === 'adventure',
  );

  const pCtx = await browser.newContext();
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const { ws: pWs, act: pAct, snapshot: own } = await gmSocket(pCtx, baseURL!, adv.id);
  await pAct(
    {
      type: 'character.create',
      name: 'Ada',
      templateId: 'dnd5e',
      ownerPlayerId: own.players.find((p) => p.name === 'Alex')!.id,
    },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  pWs.close();
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  const draw = player.getByRole('button', { name: 'Zeichnen', exact: true });
  await expect(draw).toBeVisible();
  await expect(player.getByRole('button', { name: 'W20', exact: true })).toBeVisible();

  // SL schaltet Zeichnen und Würfeln ab: verschwindet sofort beim Spieler, Chat und Lineal bleiben.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Spieler' }).click();
  await gm.getByLabel('Zeichnen und Zauberflächen', { exact: true }).click();
  await gm.getByRole('checkbox', { name: 'Frei würfeln' }).click();
  await expect(draw).toHaveCount(0);
  await expect(player.getByRole('button', { name: 'W20', exact: true })).toHaveCount(0);
  await expect(player.getByRole('button', { name: 'Lineal', exact: true })).toBeVisible();
  await expect(player.locator('#chat-input')).toBeVisible();

  // Auch der eigene Bogen bietet dann keine Würfel mehr an, die der Server ablehnen würde.
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const sheet = player.getByRole('dialog', { name: 'Ada' });
  await expect(sheet.getByLabel('Name', { exact: true })).toBeVisible();
  const sheetDice = sheet.getByRole('button', { name: /^Würfeln: / });
  await expect(sheetDice).toHaveCount(0);
  await gm.getByRole('checkbox', { name: 'Frei würfeln' }).click();
  await expect(sheetDice.first()).toBeVisible();
  await gm.getByRole('checkbox', { name: 'Frei würfeln' }).click();
  await expect(sheetDice).toHaveCount(0);
  await player.keyboard.press('Escape');
  await player.getByRole('tab', { name: 'Protokoll' }).click();

  // Ausnahme nur für Alex: zeichnen wieder erlaubt, Lineal gesperrt.
  await gm.getByTestId('own-rights').locator('summary').click();
  await gm.getByLabel('Zeichnen und Zauberflächen: Alex').selectOption('on');
  await expect(draw).toBeVisible();
  await gm.getByLabel('Lineal: Alex').selectOption('off');
  await expect(player.getByRole('button', { name: 'Lineal', exact: true })).toHaveCount(0);
  await gm.getByLabel('Lineal: Alex').selectOption('');
  await expect(player.getByRole('button', { name: 'Lineal', exact: true })).toBeVisible();

  // Bildschirm am Tisch tritt über denselben Link als Zuschauer bei.
  const tvCtx = await browser.newContext();
  const tv = await tvCtx.newPage();
  await tv.goto(`/join/${adv.inviteToken}`);
  await tv.getByLabel('Dein Name').fill('Bildschirm');
  await tv.getByLabel('Nur zuschauen').check();
  await tv.getByRole('button', { name: 'Beitreten' }).click();
  await expect(tv.getByTestId('spectator-badge')).toBeVisible();
  await expect(tv.locator('#chat-input')).toHaveCount(0);
  await expect(tv.getByRole('toolbar')).toHaveCount(0);
  await player.locator('#chat-input').fill('Guten Abend');
  await player.locator('#chat-input').press('Enter');
  await expect(tv.locator('.log')).toContainText('Guten Abend');
  const wide = tv.getByRole('button', { name: 'Nur Karte' });
  await wide.click();
  await expect(tv.getByRole('tablist')).toHaveCount(0);
  // Zeichenfläche wächst mit (Pixi selbst hört nur auf die Fenstergröße).
  await expect
    .poll(async () => (await tv.locator('[data-testid=map] canvas').boundingBox())!.width)
    .toBeGreaterThan(1350);
  await wide.click();
  await expect(tv.getByRole('tablist')).toBeVisible();

  // SL macht aus dem Zuschauer einen Spieler: sofort wirksam.
  await gm.getByLabel('Zuschauer: Bildschirm').click();
  await expect(tv.locator('#chat-input')).toBeVisible();
  await expect(tv.getByTestId('spectator-badge')).toHaveCount(0);
  ws.close();
});
