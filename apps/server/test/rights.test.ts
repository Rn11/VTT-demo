import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_RIGHTS, GROUP_EYES, type ClientMessage, type ServerMessage } from '@vtt/shared';
import {
  Agent,
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Server,
} from './helpers';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const isError = (m: ServerMessage) => m.type === 'error';
const up = (kind: string) => (m: ServerMessage) => m.type === 'upsert' && m.kind === kind;
const itemOf = <T>(m: ServerMessage) => (m as unknown as { item: T }).item;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const tv = new Agent(srv.base);
  await tv.post(`/api/join/${adv.inviteToken}`, { name: 'Bildschirm', spectator: true });
  const g = await Client.connect(srv.base, adv.id, gm);
  const active = g.next(up('adventure'));
  const sceneId = itemOf<{ id: string }>(
    await g.act({ type: 'scene.create', name: 'Gruft' }, up('scene')),
  ).id;
  await active;
  const a = await Client.connect(srv.base, adv.id, alex);
  const t = await Client.connect(srv.base, adv.id, tv);
  open.push(g, a, t);
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  const token = async (name: string, x: number, ownerPlayerId: string | null) =>
    itemOf<{ id: string }>(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#666666',
          x,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId,
        },
        up('token'),
      ),
    ).id;
  return { gm, adv, g, a, t, tv, sceneId, pid, token };
}

const drawing = (sceneId: string): ClientMessage => ({
  type: 'drawing.create',
  sceneId,
  kind: 'line',
  points: [0, 0, 10, 10],
  color: '#ff0000',
  width: 2,
  text: '',
  gmOnly: false,
});

describe('Rechte der Spieler', () => {
  it('sperrt genau das Abgeschaltete, die SL darf weiter alles', async () => {
    const { g, a, sceneId } = await setup();
    expect(a.state.adventure.rights).toEqual(DEFAULT_RIGHTS);
    const told = a.next(up('adventure'));
    g.send({
      type: 'rights.update',
      rights: { draw: false, ruler: false, ping: false, journal: false, dice: false },
    });
    const adv = itemOf<{ rights: object; inviteToken?: string }>(await told);
    expect(Object.values(adv.rights)).toEqual([false, false, false, false, false, false]);
    expect(adv.inviteToken).toBeUndefined();

    const blocked: ClientMessage[] = [
      drawing(sceneId),
      { type: 'map.ruler', sceneId, line: { ax: 0, ay: 0, bx: 5, by: 5 } },
      { type: 'map.ping', sceneId, x: 1, y: 1 },
      { type: 'map.pointer', sceneId, at: { x: 1, y: 1 } },
      { type: 'journal.create', title: 'X', body: '' },
      { type: 'dice.roll', expression: 'd20' },
    ];
    for (const msg of blocked)
      expect(await a.act(msg, isError), msg.type).toMatchObject({ code: 'rightDisabled' });
    // Chat bleibt frei.
    await a.act({ type: 'chat.send', text: 'Hallo' }, (m) => m.type === 'message');
    await g.act(drawing(sceneId), up('drawing'));

    // Einzeln wieder erlauben.
    const again = a.next(up('adventure'));
    g.send({ type: 'rights.update', rights: { dice: true } });
    await again;
    await a.act({ type: 'dice.roll', expression: 'd20' }, (m) => m.type === 'message');
    expect(await a.act(drawing(sceneId), isError)).toMatchObject({ code: 'rightDisabled' });
  });

  it('Ausnahme je Spieler geht vor und gilt nur für diesen', async () => {
    const { g, a, adv, sceneId, pid } = await setup();
    const kim = await Client.connect(
      srv.base,
      adv.id,
      await joinPlayer(srv.base, adv.inviteToken, 'Kim'),
    );
    open.push(kim);
    const id = pid('Alex');
    const roll: ClientMessage = { type: 'dice.roll', expression: 'd20' };
    const isMessage = (m: ServerMessage) => m.type === 'message';
    const own = async (rights: Record<string, boolean | null>) => {
      const told = a.next(up('player'));
      g.send({ type: 'rights.player', id, rights });
      return itemOf<{ rights?: object }>(await told).rights;
    };

    await g.act({ type: 'rights.update', rights: { dice: false } }, up('adventure'));
    expect(await own({ dice: true, draw: false })).toEqual({ dice: true, draw: false });
    await a.act(roll, isMessage);
    expect(await a.act(drawing(sceneId), isError)).toMatchObject({ code: 'rightDisabled' });
    expect(await kim.act(roll, isError)).toMatchObject({ code: 'rightDisabled' });
    await kim.act(drawing(sceneId), up('drawing'));

    // Bleibt gespeichert: aber andere Spieler erfahren es nie.
    const again = await Client.connect(
      srv.base,
      adv.id,
      await joinPlayer(srv.base, adv.inviteToken, 'Mia'),
    );
    open.push(again);
    expect(again.state.players.find((p) => p.id === id)!.rights).toBeUndefined();
    await kim.settle(0);
    for (const m of kim.messages)
      if (m.type === 'upsert' && m.kind === 'player') expect(m.item.rights).toBeUndefined();

    // Einzelnes zurück auf „wie Gruppe“, das andere bleibt.
    expect(await own({ dice: null })).toEqual({ draw: false });
    expect(await a.act(roll, isError)).toMatchObject({ code: 'rightDisabled' });
    // Umbenennen lässt die Ausnahme stehen.
    const renamed = a.next(up('player'));
    g.send({ type: 'player.update', id, name: 'Alexa' });
    expect(itemOf<object>(await renamed)).toMatchObject({ name: 'Alexa', rights: { draw: false } });
  });

  it('Spieler dürfen Rechte und Rollen nicht ändern', async () => {
    const { a, pid } = await setup();
    expect(await a.act({ type: 'rights.update', rights: { draw: false } }, isError)).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await a.act({ type: 'rights.player', id: pid('Alex'), rights: { dice: true } }, isError),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await a.act({ type: 'player.update', id: pid('Alex'), spectator: true }, isError),
    ).toMatchObject({ code: 'forbidden' });
  });
});

describe('Zuschauer', () => {
  it('sieht zu, darf aber nichts tun und bekommt keine SL-Geheimnisse', async () => {
    const { g, a, t, sceneId, token } = await setup();
    expect(t.state.me).toMatchObject({ role: 'player', spectator: true, playerId: GROUP_EYES });
    expect(g.state.players.find((p) => p.name === 'Bildschirm')!.spectator).toBe(true);
    expect(t.state.adventure.inviteToken).toBeUndefined();
    const blocked: ClientMessage[] = [
      { type: 'chat.send', text: 'Hallo' },
      { type: 'dice.roll', expression: 'd20' },
      { type: 'map.ping', sceneId, x: 1, y: 1 },
      { type: 'character.create', name: 'X', templateId: 'dnd5e', ownerPlayerId: null },
      { type: 'journal.create', title: 'X', body: '' },
      { type: 'scene.create', name: 'X' },
    ];
    for (const msg of blocked)
      expect(await t.act(msg, isError), msg.type).toMatchObject({ code: 'spectatorReadOnly' });

    const seen = t.next((m) => m.type === 'message');
    a.send({ type: 'chat.send', text: 'Guten Abend' });
    await seen;
    const since = t.messages.length;
    a.send({ type: 'dice.roll', expression: 'd20', hidden: true });
    const id = await token('Lauerer', 300, null);
    g.send({ type: 'token.update', id, hidden: true });
    const rest = await t.settle(since);
    expect(rest.some((m) => m.type === 'message')).toBe(false);
    expect(rest.some((m) => m.type === 'remove' && m.id === id)).toBe(true);
  });

  it('sieht im Dunkeln, was die Spielerfiguren zusammen sehen', async () => {
    const { g, t, sceneId, pid, token } = await setup();
    const hero = await token('Ada', 100, pid('Alex'));
    const near = await token('Ghul', 200, null);
    const far = await token('Drache', 1500, null);
    g.send({ type: 'token.update', id: hero, darkvision: 4, hp: 7, hpMax: 9 });
    const since = t.messages.length;
    g.send({ type: 'scene.update', id: sceneId, darkness: 1 });
    const msgs = await t.settle(since);
    const gone = msgs.flatMap((m) => (m.type === 'remove' ? [m.id] : []));
    expect(gone).toContain(far);
    expect(gone).not.toContain(near);
    expect(gone).not.toContain(hero);
    // Sinne der Gruppe braucht er für dieselbe Sicht, Lebenspunkte nur, wenn freigegeben.
    const last = t.messages.filter(
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.id === hero,
    );
    expect(itemOf<object>(last.at(-1)!)).toMatchObject({ darkvision: 4, hp: null });
  });

  it('verborgener NSC bleibt im Kampfprotokoll geheim, auch wenn nur Zuschauer am Tisch sind', async () => {
    const { g, t, sceneId, pid, token } = await setup();
    g.send({ type: 'player.remove', id: pid('Alex') });
    g.send({ type: 'fog.update', sceneId, enabled: true });
    const npc = await token('Schattenfürst', 900, null);
    const added = g.next((m) => m.type === 'combat' && m.state.combatants.length === 1);
    g.send({
      type: 'combat.add',
      entries: [{ name: 'Schattenfürst', tokenId: npc, characterId: null, hidden: false }],
    });
    const state = (await added) as Extract<ServerMessage, { type: 'combat' }>;
    const rolled = g.next((m) => m.type === 'message');
    g.send({ type: 'combat.roll', ids: [state.state.combatants[0]!.id] });
    await rolled;
    await t.settle(0);
    expect(JSON.stringify(t.messages)).not.toContain('Schattenfürst');
  });

  it('SL schaltet die Rolle um, sofort wirksam; erneutes Beitreten ändert sie nicht', async () => {
    const { g, t, tv, adv, pid } = await setup();
    const snap = (m: ServerMessage) => m.type === 'snapshot';
    const asPlayer = t.next(snap);
    g.send({ type: 'player.update', id: pid('Bildschirm'), spectator: false });
    await asPlayer;
    expect(t.state.me).toMatchObject({ playerId: pid('Bildschirm') });
    expect(t.state.me.spectator).toBeUndefined();
    await t.act({ type: 'chat.send', text: 'Da' }, (m) => m.type === 'message');

    await t.act({ type: 'player.update', id: pid('Alex') } as ClientMessage, isError);
    const asSpectator = t.next(snap);
    g.send({ type: 'player.update', id: pid('Bildschirm'), spectator: true });
    await asSpectator;
    await tv.post(`/api/join/${adv.inviteToken}`, { name: 'Bildschirm', spectator: false });
    const again = await Client.connect(srv.base, adv.id, tv);
    open.push(again);
    expect(again.state.me.spectator).toBe(true);
    expect(await again.act({ type: 'chat.send', text: 'x' }, isError)).toMatchObject({
      code: 'spectatorReadOnly',
    });
  });
});

describe('Export', () => {
  it('nimmt die Rechte mit', async () => {
    const { gm, g, adv } = await setup();
    await g.act({ type: 'rights.update', rights: { ping: false } }, up('adventure'));
    const zip = await (await gm.get(`/api/adventures/${adv.id}/export`)).raw.arrayBuffer();
    const form = new FormData();
    form.append('file', new Blob([zip]), 'a.zip');
    const r = await gm.post('/api/import', form);
    const copy = await Client.connect(srv.base, r.json.adventure.id, gm);
    open.push(copy);
    expect(copy.state.adventure.rights).toEqual({ ...DEFAULT_RIGHTS, ping: false });
  });
});
