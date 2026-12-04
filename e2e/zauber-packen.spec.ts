import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Spielerin Ada (sehr stark) packt
 * im Kampf den Ork daneben: Zustand „gepackt“, 🤼 am Eintrag, ✋ lässt wieder los.
 */

test('Packen im Kampf: Ork gepackt, Loslassen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Ringkampf', samples: true } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const sceneId = snapshot.adventure.activeSceneId!;
  const grid = snapshot.scenes.find((s) => s.id === sceneId)?.gridSize ?? 70;
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  const upsert = (kind: string, name: string) => (m: Msg) =>
    m.type === 'upsert' && m.kind === kind && (m.item as { name: string }).name === name;
  const sheet = async (name: string, owner: string | null, str: number) => {
    const c = (
      await act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        upsert('character', name),
      )
    ).item as { id: string };
    await act(
      { type: 'character.update', id: c.id, values: { hp: 20, hpMax: 20, str, dex: str } },
      (m) => m.type === 'upsert' && (m.item as { id: string }).id === c.id,
    );
    return c;
  };
  const ada = await sheet('Ada', playerId, 60);
  const ork = await sheet('Ork', null, 1);
  const y = grid * 4.5;
  const adaTok = (
    await act({ type: 'character.place', id: ada.id, x: grid * 4.5, y }, upsert('token', 'Ada'))
  ).item as { id: string };
  const orkTok = (
    await act({ type: 'character.place', id: ork.id, x: grid * 5.5, y }, upsert('token', 'Ork'))
  ).item as { id: string };
  await act(
    {
      type: 'combat.add',
      entries: [
        { name: 'Ada', tokenId: adaTok.id, characterId: ada.id, hidden: false, initiative: 20 },
        { name: 'Ork', tokenId: orkTok.id, characterId: ork.id, hidden: false, initiative: 5 },
      ],
    },
    (m) => m.type === 'combat',
  );
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');
  ws.close();

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  const bar = player.locator('.initiative-bar');
  await expect(bar.locator('li.current')).toContainText('Ada');
  await player.evaluate((id) => {
    type Vtt = { getState(): { selectToken(id: string | null): void } };
    (window as unknown as { __vtt: Vtt }).__vtt.getState().selectToken(id);
  }, orkTok.id);
  await bar.getByTestId('man-grapple').click();
  const badge = bar.getByTestId('grapple-badge');
  await expect(badge).toBeVisible();
  await bar.screenshot({ path: test.info().outputPath('packen.png') });
  await badge.getByRole('button', { name: 'Loslassen: Ork' }).click();
  await expect(badge).toHaveCount(0);
});
