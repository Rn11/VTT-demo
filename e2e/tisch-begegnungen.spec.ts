import { expect, test } from '@playwright/test';
import { gmSocket, type Msg } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Die SL stellt im Kampf-Reiter eine
 * Begegnung aus dem Kompendium zusammen (4 Goblins gegen einen SC der Stufe 3 → tödlich), startet
 * sie per Klick: Figuren stehen, Initiative ist gewürfelt, Runde 1 läuft auch beim Spieler.
 */

test('Begegnung vorbereiten, Schwierigkeit sehen, per Klick starten', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Begegnungen', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  let sceneId = snapshot.adventure.activeSceneId;
  if (!sceneId) {
    const s = await act(
      { type: 'scene.create', name: 'Lichtung' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  }
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  const isChar = (m: Msg) => m.type === 'upsert' && m.kind === 'character';
  const pc = (
    await act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: playerId },
      isChar,
    )
  ).item as { id: string };
  await act({ type: 'character.update', id: pc.id, values: { class: 'Kämpferin 3' } }, isChar);
  ws.close();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await expect(gm.getByTestId('map').locator('canvas')).toBeVisible();
  await gm.getByRole('tab', { name: 'Kampf' }).click();
  await expect(gm.getByText('Gruppe: 1 SC (Stufe 3)')).toBeVisible();
  await gm.getByRole('button', { name: '+ Neue Begegnung' }).click();
  const card = gm.getByTestId('encounter');
  await expect(card).toBeVisible();

  await card.getByLabel('Monster hinzufügen …').fill('Goblin');
  await card.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(card.getByText('HG 1/4')).toBeVisible();
  const count = card.getByLabel('Anzahl');
  await count.fill('4');
  await count.press('Tab');
  // 4 × 50 EP × 2,5 (kleine Gruppe) = 500 ≥ 400 → tödlich.
  await expect(card.getByTestId('encounter-rating')).toContainText('Tödlich');
  await expect(card.getByTestId('encounter-rating')).toContainText('200 EP (angepasst 500)');
  await card.getByRole('checkbox', { name: 'Verdeckt' }).uncheck();

  // Aufstellung per Klick auf die Karte.
  await card.getByRole('button', { name: 'Position auf der Karte wählen' }).click();
  await expect(gm.getByText(/Auf die Karte tippen/)).toBeVisible();
  const box = (await gm.getByTestId('map').boundingBox())!;
  await gm.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(gm.getByText(/Auf die Karte tippen/)).toBeHidden();

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect(player.getByTestId('map').locator('canvas')).toBeVisible();

  await card.getByRole('button', { name: 'Starten' }).click();
  const bar = player.locator('.initiative-bar');
  await expect(bar).toContainText('Runde 1');
  await expect(bar.locator('li', { hasText: 'Goblin' })).toHaveCount(4);
  await expect(gm.locator('.combatants .init-badge').first()).not.toHaveValue('');
  await card.screenshot({ path: test.info().outputPath('begegnung.png') });

  // Kampf beenden → Belohnung: EP der Goblins vorgeschlagen, Beute an Ada.
  gm.on('dialog', (d) => void d.accept());
  await gm.getByRole('button', { name: 'Kampf beenden' }).click();
  const reward = gm.getByRole('dialog', { name: 'Belohnung verteilen' });
  await expect(reward.getByText('Aus dem Kampf: 200 EP (4 Monster).')).toBeVisible();
  await expect(reward.getByRole('checkbox', { name: 'Ada' })).toBeChecked();
  await expect(reward.getByLabel('EP gesamt')).toHaveValue('200');
  await reward.getByLabel('Münzen gesamt').fill('12');
  await reward.getByRole('button', { name: '+ Beute hinzufügen' }).click();
  await reward.getByLabel('Gegenstand').fill('Heiltrank');
  await reward.screenshot({ path: test.info().outputPath('belohnung.png') });
  await reward.getByRole('button', { name: 'Verteilen' }).click();
  await expect(reward).toBeHidden();
  await expect(player.getByText('EP: 200 für Ada (200 je Kopf).')).toBeVisible();
  await expect(player.getByText('Ada erhält 1× Heiltrank.')).toBeVisible();

  // Geführter Stufenaufstieg im eigenen Bogen: Kämpferin 3 → 4, Durchschnitt (W10 → 6 TP).
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const sheet = player.getByRole('dialog', { name: 'Ada' });
  await sheet.getByRole('button', { name: /Stufenaufstieg/ }).click();
  const up = sheet.getByTestId('levelup');
  await expect(up.getByLabel('Klasse', { exact: true })).toHaveValue('fighter');
  await up.getByRole('radio', { name: 'Durchschnitt' }).check();
  const preview = up.getByTestId('levelup-preview');
  await expect(preview).toContainText('3 → 4');
  await expect(preview).toContainText('Attributswerterhöhung');
  // Unterklasse verspätet → „Später“; Attributswerterhöhung +2 auf GE.
  await expect(up.getByLabel('Unterklasse', { exact: true })).toHaveValue('later');
  await up.getByLabel('Attribut', { exact: true }).selectOption('dex');
  await expect(preview).toContainText('GE');
  await expect(preview).toContainText('Attributswerterhöhung: GE +2');
  await up.screenshot({ path: test.info().outputPath('stufenaufstieg.png') });
  await up.getByRole('button', { name: 'Aufsteigen' }).click();
  await expect(sheet.getByLabel('Klasse & Stufe')).toHaveValue('Kämpferin 4');
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.getByText('Ada erreicht Stufe 4: +6 TP (W10: 6).')).toBeVisible();
  await gmCtx.close();
  await pCtx.close();
});
