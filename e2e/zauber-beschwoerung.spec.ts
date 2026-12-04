import { expect, test } from '@playwright/test';
import { gmSocket, type Msg } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Spielerin beschwört aus dem Bogen
 * einen Vertrauten (Eule erscheint, lässt sich entlassen) und hängt einen Wolf als Begleiter an.
 */

test('Vertrauter beschwören und Begleiter anhängen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Hexenwald', samples: true } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const sceneId = snapshot.adventure.activeSceneId!;
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  const upsert = (kind: string, name: string) => (m: Msg) =>
    m.type === 'upsert' && m.kind === kind && (m.item as { name: string }).name === name;
  const ada = (
    await act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: playerId },
      upsert('character', 'Ada'),
    )
  ).item as { id: string };
  await act(
    {
      type: 'character.update',
      id: ada.id,
      values: { hp: 20, hpMax: 20, slotMax1: 2 },
      items: [
        {
          kind: 'ability',
          name: 'Vertrauten finden',
          qty: 1,
          note: '',
          roll: '',
          uses: null,
          usesMax: null,
          level: 1,
        },
      ],
    },
    (m) => m.type === 'upsert' && (m.item as { id: string }).id === ada.id,
  );
  await act({ type: 'character.place', id: ada.id, x: 300, y: 300 }, upsert('token', 'Ada'));
  ws.close();

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const row = player.getByTestId('summon-Vertrauten finden');
  await row.getByLabel('Gestalt').selectOption('srd-m-cat');
  await row.getByRole('button', { name: 'Beschwören' }).click();
  const dismiss = row.getByRole('button', { name: /Katze ✕/ });
  await expect(dismiss).toBeVisible();
  await row.screenshot({ path: test.info().outputPath('beschwoerung.png') });
  await dismiss.click();
  await expect(dismiss).toHaveCount(0);

  const companions = player.getByTestId('companions');
  await companions.getByLabel('Gestalt').selectOption('srd-m-wolf');
  await companions.getByRole('button', { name: '+ Begleiter' }).click();
  await expect(companions).toContainText('🐾 Wolf');
  await gmCtx.close();
  await pCtx.close();
});
