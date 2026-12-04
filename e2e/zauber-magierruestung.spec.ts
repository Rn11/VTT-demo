import { expect, test } from './test';
import { gmSocket } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Magierin wirkt Magierrüstung aus
 * dem Bogen: Zauberplatz weg, RK 13 + GE; Anlegen einer Rüstung beendet sie.
 */

const entry = (kind: 'item' | 'ability', name: string, level?: number) => ({
  kind,
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...(level !== undefined ? { level } : {}),
});

test('Magierrüstung wirken und durch Rüstung beenden', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Schutzzauber', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const mira = (
    await act(
      { type: 'character.create', name: 'Mira', templateId: 'dnd5e', ownerPlayerId: playerId },
      (m) => m.type === 'upsert' && (m.item as { name: string }).name === 'Mira',
    )
  ).item as { id: string };
  await act(
    {
      type: 'character.update',
      id: mira.id,
      values: { class: 'Magierin 1', dex: 14, slotMax1: 2, slot1: 2 },
      items: [entry('ability', 'Magierrüstung', 1), entry('item', 'Lederrüstung')],
    },
    (m) => m.type === 'upsert' && (m.item as { id: string }).id === mira.id,
  );
  ws.close();

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Mira' }).click();
  const sheet = player.getByRole('dialog', { name: 'Mira' });
  const armor = sheet.getByTestId('sheet-armor');
  await armor.getByTestId('mage-armor-cast').click();
  await expect(armor).toContainText('Rüstungsklasse 15');
  await expect(armor).toContainText('Magierrüstung wirkt');
  await armor.screenshot({ path: test.info().outputPath('magierruestung.png') });

  // Lederrüstung anlegen: Magierrüstung endet, RK 11 + 2.
  await sheet.getByRole('button', { name: /^Anlegen.*: Lederrüstung$/ }).click();
  await expect(armor).toContainText('Rüstungsklasse 13');
  await expect(armor).not.toContainText('Magierrüstung wirkt');
});
