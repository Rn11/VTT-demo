import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Druidin nimmt im Bogen Wolfsgestalt an;
 * Schaden über die TP des Wolfs hinaus holt sie mit Restschaden zurück.
 */

const WOLF_HP = 11;

test('Tiergestalt annehmen, bei 0 TP mit Restschaden zurück', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Mondhain', samples: true } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const ownerPlayerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const upsert = (kind: string, name: string) => (m: Msg) =>
    m.type === 'upsert' && m.kind === kind && (m.item as { name: string }).name === name;
  const ada = (
    await act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId },
      upsert('character', 'Ada'),
    )
  ).item as { id: string };
  await act(
    { type: 'character.update', id: ada.id, values: { class: 'Druide 4', hp: 27, hpMax: 30 } },
    upsert('character', 'Ada'),
  );
  const token = (
    await act({ type: 'character.place', id: ada.id, x: 300, y: 300 }, upsert('token', 'Ada'))
  ).item as { id: string };

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const shape = player.getByTestId('shape');
  // Braunbär ist für Stufe 4 zu stark.
  await expect(shape.getByLabel('Gestalt', { exact: true })).not.toContainText('Braunbär');
  await shape.getByLabel('Gestalt', { exact: true }).selectOption('srd-m-wolf');
  await shape.screenshot({ path: test.info().outputPath('gestalt-wahl.png') });
  await shape.getByRole('button', { name: 'Verwandeln' }).click();
  await expect(shape).toContainText('Tiergestalt: Wolf');
  await expect(shape).toContainText('Eigene TP: 27/30');
  await expect(shape).toContainText('noch 2:00 h');
  await expect(player.getByLabel('TP aktuell')).toHaveValue(String(WOLF_HP));
  await player.screenshot({ path: test.info().outputPath('gestalt-wolf.png') });

  await player.setViewportSize({ width: 390, height: 844 });
  const box = (await shape.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await player.screenshot({ path: test.info().outputPath('gestalt-handy.png') });

  await act(
    { type: 'token.hpDelta', ids: [token.id], delta: -(WOLF_HP + 5) },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  await expect(shape.getByRole('button', { name: 'Verwandeln' })).toBeVisible();
  await expect(player.getByLabel('TP aktuell')).toHaveValue('22');

  // SL verwandelt sie; die Konzentration der Magierin hält den Zauber.
  await act(
    { type: 'character.create', name: 'Mia', templateId: 'dnd5e', ownerPlayerId: null },
    upsert('character', 'Mia'),
  );
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  await gm.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const gmShape = gm.getByTestId('shape');
  await gmShape.getByLabel('Art', { exact: true }).selectOption('polymorph');
  await gmShape.getByLabel('Wirker').selectOption({ label: 'Wirker: Mia' });
  await gmShape.screenshot({ path: test.info().outputPath('verwandlung-wirker.png') });
  await gmShape.getByRole('button', { name: 'Verwandeln' }).click();
  await expect(shape).toContainText('noch 60 min');
  await shape.screenshot({ path: test.info().outputPath('verwandlung-rest.png') });
  await act({ type: 'time.advance', seconds: 3600 }, (m) => m.type === 'time');
  await expect(shape.getByRole('button', { name: 'Verwandeln' })).toBeVisible();
  await expect(player.getByLabel('TP aktuell')).toHaveValue('22');
  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
