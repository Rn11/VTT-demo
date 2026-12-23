import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Fackeln brennen ab (#116): Spieler
 * zündet eine Fackel aus dem Bogen an, die SL stellt die Uhr vor, die Fackel erlischt.
 */

type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };

const selectAt = async (page: Page, x: number, y: number) => {
  await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await expect(async () => {
    const p = await page.evaluate(
      ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
      [x, y],
    );
    await page.mouse.click(p.x, p.y);
    await expect(page.getByTestId('selected-token-chip')).toBeVisible({ timeout: 1500 });
  }).toPass();
};

test('Fackel anzünden, abbrennen, erloschen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Fackeln', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const { ws, act, snapshot } = await gmSocket(gmCtx, baseURL!, adv.id);
  const made = await act({ type: 'scene.create', name: 'Gruft' }, (m) => m.type === 'upsert');
  const scene = made.item as { id: string; gridSize: number };
  await act({ type: 'fog.update', sceneId: scene.id, enabled: false }, (m) => m.type === 'upsert');
  const char = await act(
    {
      type: 'character.create',
      name: 'Alrik',
      templateId: 'dnd5e',
      ownerPlayerId: snapshot.players[0]!.id,
    },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  const id = (char.item as { id: string }).id;
  const torch = { kind: 'item', name: 'Fackel', qty: 1, note: '', roll: '' };
  await act(
    { type: 'character.update', id, items: [{ ...torch, uses: null, usesMax: null }] },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  const at = 5.5 * scene.gridSize;
  await act(
    { type: 'character.place', id, x: at, y: at },
    (m) => m.type === 'upsert' && m.kind === 'token',
  );

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await selectAt(player, at, at);
  const torchBox = player.getByTestId('torch');
  await expect(torchBox.getByRole('button')).toHaveText(['Fackel']);
  await torchBox.getByRole('button', { name: 'Fackel' }).click();
  await expect(torchBox).toContainText('60 min');

  await act({ type: 'time.advance', seconds: 50 * 60 }, (m) => m.type === 'time');
  await expect(torchBox).toContainText('10 min');
  await expect(player.locator('.log')).toContainText(
    'Die Fackel von Alrik brennt nur noch 10 Min.',
  );
  await torchBox.getByRole('button', { name: 'Löschen' }).click();
  await torchBox.getByRole('button', { name: 'Fackel (10 min)' }).click();
  await player.screenshot({ path: 'test-results/fackel.png' });

  await act({ type: 'time.advance', seconds: 600 }, (m) => m.type === 'time');
  await expect(player.locator('.log')).toContainText('Die Fackel von Alrik ist erloschen.');
  // Vorrat verbraucht: nichts mehr anzuzünden.
  await expect(torchBox).toHaveCount(0);

  // Licht-Zauber (#147): leuchtet eine Stunde, abdecken und wieder freigeben.
  await act(
    {
      type: 'character.update',
      id,
      items: [{ ...torch, kind: 'ability', name: 'Licht', uses: null, usesMax: null }],
    },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Alrik' }).click();
  const spell = player.getByTestId('light-Licht');
  await expect(spell).toContainText('Licht 4 Felder · 60 min');
  await spell.getByRole('button', { name: 'Leuchten lassen' }).click();
  await expect(torchBox).toContainText('✨ Licht · 60 min');
  await player.screenshot({ path: test.info().outputPath('licht-zauber.png') });
  await player.keyboard.press('Escape');
  await torchBox.getByRole('button', { name: 'Abdecken' }).click();
  await torchBox.getByRole('button', { name: 'Licht (60 min)' }).click();
  await act({ type: 'time.advance', seconds: 3600 }, (m) => m.type === 'time');
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.locator('.log')).toContainText('„Licht“ an Alrik erlischt.');
  ws.close();
});
