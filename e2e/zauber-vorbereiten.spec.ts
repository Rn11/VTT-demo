import { expect, test } from './test';
import { gmSocket } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Klerikerin bereitet zwei von drei
 * Zaubern vor; nur diese (plus Zaubertrick) erscheinen als Schnellwurf, danach ist bis zur
 * langen Rast gesperrt.
 */

const spell = (name: string, level: number) => ({
  kind: 'ability',
  name,
  qty: 1,
  note: '',
  roll: '1d8',
  uses: null,
  usesMax: null,
  level,
});

test('Zauber vorbereiten: nur vorbereitete als Schnellwurf', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Gebetbuch', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const ilse = (
    await act(
      { type: 'character.create', name: 'Ilse', templateId: 'dnd5e', ownerPlayerId: playerId },
      (m) => m.type === 'upsert' && (m.item as { name: string }).name === 'Ilse',
    )
  ).item as { id: string };
  await act(
    {
      type: 'character.update',
      id: ilse.id,
      values: { class: 'Klerikerin 1', wis: 12, slotMax1: 2, slot1: 2 },
      items: [
        spell('Heilige Flamme', 0),
        spell('Wunden heilen', 1),
        spell('Lenkendes Geschoss', 1),
        spell('Segnen', 1),
      ],
    },
    (m) => m.type === 'upsert' && (m.item as { id: string }).id === ilse.id,
  );
  ws.close();

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Ilse' }).click();
  const sheet = player.getByRole('dialog', { name: 'Ilse' });
  const prep = sheet.getByTestId('sheet-prepare');
  await expect(prep).toContainText('Vorbereitete Zauber (0/2)');
  await prep.getByRole('checkbox', { name: /Wunden heilen/ }).check();
  await prep.getByRole('checkbox', { name: /Segnen/ }).check();
  await expect(prep.getByRole('checkbox', { name: /Lenkendes Geschoss/ })).toBeDisabled();
  await prep.screenshot({ path: test.info().outputPath('zauber-vorbereiten.png') });
  await prep.getByRole('button', { name: /Vorbereiten/ }).click();
  await expect(prep).toContainText('Neu vorbereiten erst nach einer langen Rast.');
  await expect(prep.getByRole('checkbox', { name: /Segnen/ })).toBeChecked();
  await expect(prep.getByRole('checkbox', { name: /Segnen/ })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Schließen' }).click();

  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.locator('.log')).toContainText('Ilse bereitet 2 Zauber vor.');
  await player.getByLabel('Ich spiele als').selectOption(ilse.id);
  const box = player.getByTestId('quick-rolls');
  await expect(box.getByTestId('quick-roll').filter({ hasText: 'Segnen' })).toHaveCount(1);
  await expect(box.getByTestId('quick-roll').filter({ hasText: 'Heilige Flamme' })).toHaveCount(1);
  await expect(box.getByTestId('quick-roll').filter({ hasText: 'Lenkendes Geschoss' })).toHaveCount(
    0,
  );
  await gmCtx.close();
  await pCtx.close();
});
