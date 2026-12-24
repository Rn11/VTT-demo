import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Monster zaubern (#217): Der Magier
 * wirkt in seinem Zug aus der Box auf der Karte; Plätze zählen herunter, verdeckt Gewirktes und die
 * Zauberliste bleiben bei der SL. Ein älterer Bogen übernimmt seine Zauber aus dem Text.
 */

test('Magier wirkt offen und verdeckt aus der Zugbox', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Magierturm', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    const s = await act(
      { type: 'scene.create', name: 'Turm' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  }
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  const at = { sceneId, x: 500, y: 300, hidden: false, assetId: null };
  const mage = (
    await act(
      { type: 'compendium.spawn', entryId: 'srd-m-mage', ...at },
      (m: Msg) => m.type === 'upsert' && m.kind === 'token',
    )
  ).item as { id: string; characterId: string };
  const entry = { name: 'Magier', tokenId: mage.id, characterId: mage.characterId };
  await act(
    { type: 'combat.add', entries: [{ ...entry, hidden: false, initiative: 20 }] },
    (m) => m.type === 'combat',
  );
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect(player.getByTestId('map').locator('canvas')).toBeVisible();

  const turn = gm.locator('.monster-turn');
  const spells = turn.getByTestId('monster-spells');
  await expect(spells.locator('summary').first()).toContainText('3: 3/3');
  // Angriffe bleiben oben, Zauber stehen nur in ihrer Liste.
  await expect(turn.getByRole('button', { name: /Dolch/ }).first()).toBeVisible();
  await spells.locator('summary').first().click();
  const fireball = spells.getByTestId('monster-spell-Feuerball');
  await expect(fireball).toContainText('SG 14');
  await fireball.getByRole('button', { name: 'Wirken' }).click();
  await expect(spells.locator('summary').first()).toContainText('3: 2/3');
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.getByText('Feuerball (Grad 3)').first()).toBeVisible();
  if (process.env['SHOT']) await turn.screenshot({ path: `${process.env['SHOT']}-zug.png` });

  // Verdeckt: Nebelschritt sieht nur die SL.
  await turn.getByRole('checkbox', { name: /verdeckt/i }).check();
  const misty = spells.getByTestId('monster-spell-Nebelschritt');
  await misty.getByTestId('plain-cast').click();
  await expect(spells.locator('summary').first()).toContainText('2: 2/3');
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.locator('.log').getByText('Nebelschritt (Grad 2)').first()).toBeVisible();
  await expect(player.getByText('Nebelschritt')).toHaveCount(0);

  // Älterer Bogen ohne Zauberzeilen: aus dem Text übernehmen.
  await act(
    { type: 'character.update', id: mage.characterId, items: [] },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  await expect(spells).toHaveCount(0);
  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  await gm.getByTestId('character').filter({ hasText: 'Magier' }).click();
  await gm.getByTestId('monster-spells-read').click();
  await expect(spells.locator('summary').first()).toContainText('Zauber (16)');
  await expect(gm.getByTestId('monster-spells-read')).toHaveCount(0);
  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
