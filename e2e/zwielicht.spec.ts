import { expect, test } from '@playwright/test';
import { gmSocket, type Msg } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Licht in den Regeln: Ada trägt eine
 * Fackel, ein Ork schießt aus der Dunkelheit → Vorteil im Protokoll. Zündet er selbst Licht an,
 * sieht sie ihn, der Vorteil entfällt.
 */

test('Dunkelheit: ungesehener Angreifer mit Vorteil, Licht hebt ihn auf', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Zwielicht', samples: false } })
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
      { type: 'scene.create', name: 'Gruft' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    sceneId = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  }
  const cell = 70; // Raster ist egal: Abstände in Feldern, Dunkelsicht reicht weit genug.
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  await act({ type: 'scene.update', id: sceneId, darkness: 1 }, (m) => m.type === 'upsert');
  const upsert = (kind: string, name: string) => (m: Msg) =>
    m.type === 'upsert' && m.kind === kind && (m.item as { name: string }).name === name;
  const sheet = async (name: string, owner: string | null, values: Record<string, number>) => {
    const c = (
      await act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        upsert('character', name),
      )
    ).item as { id: string };
    await act(
      { type: 'character.update', id: c.id, values: { hp: 30, hpMax: 30, ac: 12, ...values } },
      (m) => m.type === 'upsert' && (m.item as { id: string }).id === c.id,
    );
    return c.id;
  };
  const token = async (name: string, cx: number, characterId: string, owner: string | null) => {
    const t = (
      await act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#aa3333',
          x: (cx + 0.5) * cell,
          y: 2.5 * cell,
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        },
        upsert('token', name),
      )
    ).item as { id: string };
    await act(
      { type: 'token.update', id: t.id, characterId },
      (m) =>
        m.type === 'upsert' && (m.item as { characterId?: string }).characterId === characterId,
    );
    return t.id;
  };
  const ada = await sheet('Ada', playerId, {});
  const adaTok = await token('Ada', 2, ada, playerId);
  const ork = await sheet('Ork', null, {});
  const orcTok = await token('Ork', 8, ork, null);
  await act(
    { type: 'token.update', id: adaTok, light: 1 },
    (m) => m.type === 'upsert' && (m.item as { light?: number }).light === 1,
  );

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Protokoll' }).click();

  const strike = (label: string) =>
    act(
      {
        type: 'dice.roll',
        expression: 'd20+4',
        label,
        as: ork,
        attack: { targetIds: [adaTok] },
      },
      (m) => m.type === 'message',
    );
  await strike('Kurzbogen');
  const entry = player.getByTestId('log-entry').filter({ hasText: 'Kurzbogen' }).last();
  await expect(entry.getByTestId('attack-advantage')).toContainText('Angreifer nicht zu sehen');
  // Ada steht im Licht: der Ork sieht sie.
  await expect(entry).not.toContainText('Ziel nicht zu sehen');

  await act(
    { type: 'token.update', id: orcTok, light: 1 },
    (m) => m.type === 'upsert' && (m.item as { light?: number }).light === 1,
  );
  await strike('Zweiter Pfeil');
  const lit = player.getByTestId('log-entry').filter({ hasText: 'Zweiter Pfeil' }).last();
  await expect(lit).toBeVisible();
  await expect(lit).not.toContainText('nicht zu sehen');

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
