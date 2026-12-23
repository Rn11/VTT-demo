import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/* Läuft nach table.spec (Dateiname), das das Konto einrichtet. */

const PHONE = { width: 390, height: 844 };
const item = { qty: 1, note: 'Lange Notiz zum Gegenstand', roll: '3d4+3', uses: 3, usesMax: 7 };

test('Handy: Charakterbogen mit Gegenstand und Zauber passt in die Breite', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Handybogen', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };

  const pCtx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true });
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const { ws, act, snapshot } = await gmSocket(pCtx, baseURL!, adv.id);
  const created = await act(
    {
      type: 'character.create',
      name: 'Ada',
      templateId: 'dnd5e',
      ownerPlayerId: snapshot.players.find((p) => p.name === 'Alex')!.id,
    },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  await act(
    {
      type: 'character.update',
      id: (created.item as { id: string }).id,
      items: [
        { ...item, kind: 'item', name: 'Zauberstab der Magischen Geschosse' },
        { ...item, kind: 'ability', name: 'Feuerwand' },
      ],
    },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  ws.close();
  const gm = await gmSocket(gmCtx, baseURL!, adv.id);
  await gm.act({ type: 'scene.create', name: 'Hof' }, (m) => m.type === 'upsert');
  gm.ws.close();

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const sheet = player.getByRole('dialog', { name: 'Ada' });
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
  const overflow = await sheet
    .locator('.modal-body')
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // Fläche setzen: Bogen zu, die Karte über dem Reiter rollt ins Bild.
  await sheet
    .getByTestId('area-Feuerwand')
    .getByRole('button', { name: 'Auf Karte setzen' })
    .click();
  await expect(sheet).toBeHidden();
  await expect(player.getByTestId('map')).toBeInViewport({ ratio: 0.95 });
});
