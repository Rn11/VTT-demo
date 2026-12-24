import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Eigene Effekte (#227): Die SL legt am
 * Handy einen Effekt mit Folgen an und speichert ihn als Vorlage; der Spieler sieht ihn, entfernen kann nur die SL.
 */

const PHONE = { width: 390, height: 844 };

test('Effekt mit Folgen anlegen, als Vorlage speichern, entfernen', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext({ viewport: PHONE });
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Effekte', samples: true },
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
  const placed = await act(
    {
      type: 'token.create',
      sceneId: snapshot.adventure.activeSceneId!,
      name: 'Ada',
      assetId: null,
      color: '#aa3333',
      x: 300,
      y: 300,
      size: 1,
      hidden: false,
      ownerPlayerId,
    },
    (m: Msg) => m.type === 'upsert' && m.kind === 'token',
  );
  const tokenId = (placed.item as { id: string }).id;
  await act(
    { type: 'token.update', id: tokenId, characterId: ada },
    (m: Msg) => m.type === 'upsert' && m.kind === 'token',
  );
  await act(
    {
      type: 'combat.add',
      entries: [{ name: 'Ada', tokenId, characterId: ada, hidden: false }],
    },
    (m: Msg) => m.type === 'combat',
  );

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Kampf' }).click();
  await gm.getByRole('button', { name: '+ Effekt' }).click();
  const form = gm.getByTestId('effect-form');
  await form.getByLabel('Effekt', { exact: true }).fill('Mondsegen');
  await form.getByText('Folgen, die mitrechnen').click();
  await form.getByLabel('Rettung', { exact: true }).fill('quatsch');
  await expect(form.getByRole('button', { name: 'Hinzufügen' })).toBeDisabled();
  await form.getByLabel('Rettung', { exact: true }).fill('1W4');
  await form.getByLabel('RK', { exact: true }).fill('2');
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-form.png` });
  // Nichts ragt am Handy seitlich hinaus.
  const wide = await form.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(wide).toBeLessThanOrEqual(0);
  await form.getByRole('button', { name: 'Als Vorlage speichern' }).click();
  await expect(form.getByRole('button', { name: /^.{1,3} Mondsegen$/ })).toBeVisible();
  await form.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(gm.getByTestId('token-effect')).toContainText('Rettung +1W4, RK +2');
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-chip.png` });

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Kampf' }).click();
  await expect(player.getByTestId('token-effect')).toContainText('Mondsegen');
  await expect(player.getByRole('button', { name: 'Effekt entfernen: Mondsegen' })).toHaveCount(0);

  await gm.getByRole('button', { name: 'Effekt entfernen: Mondsegen' }).click();
  await expect(player.getByTestId('token-effect')).toHaveCount(0);
  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
