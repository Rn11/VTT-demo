import { expect, test, type BrowserContext } from '@playwright/test';
import WebSocket from 'ws';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Gegenzauber: Ork-Magier wirkt einen
 * Feuerball, die Spielerin bekommt das Angebot im Protokoll und unterbricht den Zauber.
 */

type Msg = { type: string; [k: string]: unknown };

/** WebSocket der Spielleitung für den Aufbau (Bögen, Figuren, Kampf) ohne Klickstrecke. */
async function gmSocket(ctx: BrowserContext, base: string, advId: string) {
  const cookie = (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?adventure=${advId}`, {
    headers: { cookie },
  });
  const seen: Msg[] = [];
  let waiters: { pred: (m: Msg) => boolean; resolve: (m: Msg) => void }[] = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(String(raw)) as Msg;
    seen.push(m);
    waiters = waiters.filter((w) => (w.pred(m) ? (w.resolve(m), false) : true));
  });
  const next = (pred: (m: Msg) => boolean) =>
    new Promise<Msg>((resolve) => {
      const hit = seen.find(pred);
      if (hit) resolve(hit);
      else waiters.push({ pred, resolve });
    });
  const snapshot = (await next((m) => m.type === 'snapshot')) as Msg & {
    state: {
      adventure: { activeSceneId: string };
      scenes: { id: string; gridSize: number }[];
      players: { id: string; name: string }[];
    };
  };
  const act = (msg: Msg, pred: (m: Msg) => boolean) => {
    seen.length = 0;
    const p = next(pred);
    ws.send(JSON.stringify(msg));
    return p;
  };
  return { ws, snapshot: snapshot.state, act };
}

const item = (name: string, level: number) => ({
  kind: 'ability',
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  level,
});

test('Gegenzauber: Spielerin unterbricht den Feuerball des Orks', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Magierduell', samples: true } })
    ).json()
  ).adventure as { id: string; inviteToken: string };

  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const sceneId = snapshot.adventure.activeSceneId;
  const cell = snapshot.scenes.find((s) => s.id === sceneId)!.gridSize;
  await act({ type: 'fog.update', sceneId, enabled: false }, (m) => m.type === 'upsert');
  await act({ type: 'scene.update', id: sceneId, darkness: 0 }, (m) => m.type === 'upsert');
  const upsert = (kind: string, name: string) => (m: Msg) =>
    m.type === 'upsert' && m.kind === kind && (m.item as { name: string }).name === name;
  const sheet = async (name: string, owner: string | null) => {
    const c = (
      await act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        upsert('character', name),
      )
    ).item as { id: string };
    await act(
      {
        type: 'character.update',
        id: c.id,
        values: { hp: 30, hpMax: 30, ac: 12, slotMax3: 1 },
        items: [item('Gegenzauber', 3), item('Feuerball', 3)],
      },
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
  const ada = await sheet('Ada', playerId);
  const adaTok = await token('Ada', 2, ada, playerId);
  const ork = await sheet('Ork-Magier', null);
  const orcTok = await token('Ork-Magier', 3, ork, null);
  await act(
    {
      type: 'combat.add',
      entries: [
        { name: 'Ada', tokenId: adaTok, characterId: ada, hidden: false, initiative: 20 },
        { name: 'Ork-Magier', tokenId: orcTok, characterId: ork, hidden: false, initiative: 5 },
      ],
    },
    (m) => m.type === 'combat',
  );
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Protokoll' }).click();

  await act(
    {
      type: 'spell.cast',
      label: 'Feuerball',
      as: ork,
      targetIds: [adaTok],
      ability: 'dex',
      dc: 13,
      half: true,
      damage: '8d6',
      use: { item: 'Feuerball', slot: 3 },
    },
    (m) => m.type === 'message',
  );
  const entry = player.getByTestId('log-entry').filter({ hasText: 'Feuerball' }).first();
  const counter = entry.getByTestId('reaction-counterspell');
  await expect(counter).toContainText('Gegenzauber (Ada)');
  await counter.click();
  await expect(entry.getByTestId('countered-note')).toContainText(
    'Per Gegenzauber unterbrochen (Ada)',
  );
  await expect(counter).toHaveCount(0);
  await expect(player.getByTestId('log-entry').last()).toContainText(
    'Ada unterbricht „Feuerball“ per Gegenzauber.',
  );
  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
