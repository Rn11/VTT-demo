import { expect, test } from './test';
import { gmSocket } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Zauberer 4 → 5 tauscht „Schild“
 * gegen „Feuerball“; Bogen und Protokoll zeigen den Tausch.
 */

test('Stufenaufstieg: bekannten Zauber tauschen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Tausch', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const zora = (
    await act(
      { type: 'character.create', name: 'Zora', templateId: 'dnd5e', ownerPlayerId: playerId },
      (m) => m.type === 'upsert' && (m.item as { name: string }).name === 'Zora',
    )
  ).item as { id: string };
  const spell = { kind: 'ability', qty: 1, note: '', roll: '', uses: null, usesMax: null };
  await act(
    {
      type: 'character.update',
      id: zora.id,
      values: { class: 'Zauberer 4', cha: 16, hpMax: 20 },
      items: [{ ...spell, name: 'Schild', level: 1 }],
    },
    (m) => m.type === 'upsert' && (m.item as { id: string }).id === zora.id,
  );
  ws.close();

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Zora' }).click();
  const sheet = player.getByRole('dialog', { name: 'Zora' });
  await sheet.getByRole('button', { name: /Stufenaufstieg/ }).click();
  const up = sheet.getByTestId('levelup');
  await up.getByRole('radio', { name: 'Durchschnitt' }).check();
  const swap = up.getByTestId('levelup-swap');
  await swap.getByLabel('Alter Zauber').selectOption('Schild');
  await swap.getByLabel('Neuer Zauber').selectOption('fireball');
  await expect(up.getByTestId('levelup-preview')).toContainText('Schild → Feuerball');
  await up.getByRole('button', { name: 'Aufsteigen' }).click();
  await expect(sheet.getByLabel('Klasse & Stufe')).toHaveValue('Zauberer 5');
  await sheet.getByRole('button', { name: 'Schließen' }).click();
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.locator('.log')).toContainText('Neue Zauber: Schild → Feuerball.');
  await gmCtx.close();
  await pCtx.close();
});
