import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ServerMessage, Token, TokenKnowledge } from '@vtt/shared';
import { UNKNOWN_NAME } from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

/* Was Spieler über Gegner wissen (#140): Name, Bild, Zustand, RK, Abwehr einzeln frei. */

let srv: Server;
const open: Client[] = [];
beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const up = (kind: string) => (m: ServerMessage) => m.type === 'upsert' && m.kind === kind;
const item = <T>(m: ServerMessage) => (m as unknown as { item: T }).item;
const isMessage = (m: ServerMessage) => m.type === 'message';

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const connect = async (who: typeof gm) => {
    const c = await Client.connect(srv.base, adv.id, who);
    open.push(c);
    return c;
  };
  const g = await connect(gm);
  await g.act({ type: 'scene.create', name: 'Höhle' }, up('adventure'));
  const sceneId = (await connect(gm)).state.adventure.activeSceneId!;
  const p = await connect(alex);
  const alexId = p.state.me.playerId!;
  const token = async (name: string, over: object = {}) =>
    item<Token>(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#aa0000',
          x: 100,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId: null,
          ...over,
        },
        up('token'),
      ),
    );
  const know = (ids: string[], knowledge: Partial<TokenKnowledge>) =>
    g.act({ type: 'knowledge.set', ids, knowledge }, up('token'));
  /** Letzte Fassung der Figur beim Spieler (frisch verbunden: Gesamtzustand). */
  const seen = async (id: string) =>
    (await connect(alex)).state.tokens.find((t) => t.id === id) as Token;
  /** Abwarten, bis der Spieler alles Bisherige hat. */
  const settle = async () => {
    await p.act({ type: 'chat.send', text: 'fertig' }, isMessage);
  };
  const sheet = async (name: string, values: object, ownerPlayerId: string | null = null) => {
    const c = item<{ id: string }>(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId },
        up('character'),
      ),
    );
    await g.act({ type: 'character.update', id: c.id, values } as never, up('character'));
    return c.id;
  };
  return { gm, adv, alex, alexId, g, p, sceneId, token, know, seen, settle, connect, sheet };
}

const leaks = (msgs: readonly ServerMessage[], name: string) =>
  msgs.filter((m) => JSON.stringify(m).includes(name));

describe('Was Spieler über Gegner wissen', () => {
  it('lässt ohne Einstellung Name und Bild offen und verrät sonst nichts', async () => {
    const s = await setup();
    const t = await s.token('Goblin');
    await s.g.act({ type: 'token.update', id: t.id, hp: 3, hpMax: 10 }, up('token'));
    const v = await s.seen(t.id);
    expect(v).toMatchObject({ name: 'Goblin', hp: null, hpMax: null });
    for (const k of ['knowledge', 'health', 'ac', 'defenses']) expect(v).not.toHaveProperty(k);
  });

  it('zeigt auch ohne Freigabe, wer am Boden liegt, aber nie Zahlen', async () => {
    const s = await setup();
    const foe = await s.token('Goblin');
    const cem = await s.connect(await joinPlayer(srv.base, s.adv.inviteToken, 'Cem'));
    const hero = await s.token('Cem', { ownerPlayerId: cem.state.me.playerId });
    for (const t of [foe, hero]) {
      await s.g.act({ type: 'token.update', id: t.id, hp: 0, hpMax: 10 }, up('token'));
      expect(await s.seen(t.id)).toMatchObject({ health: 'down', hp: null, hpMax: null });
      await s.g.act({ type: 'token.update', id: t.id, hp: 1, hpMax: 10 }, up('token'));
      expect(await s.seen(t.id)).not.toHaveProperty('health');
    }
  });

  it('zeigt nur den Zustand statt der LP', async () => {
    const s = await setup();
    const t = await s.token('Oger');
    await s.know([t.id], { health: true });
    for (const [hp, health] of [
      [10, 'unhurt'],
      [6, 'hurt'],
      [5, 'bad'],
      [0, 'down'],
    ] as const) {
      await s.g.act({ type: 'token.update', id: t.id, hp, hpMax: 10 }, up('token'));
      expect(await s.seen(t.id)).toMatchObject({ health, hp: null, hpMax: null });
    }
  });

  it('gibt RK und Abwehr aus dem Bogen frei und zieht Änderungen nach', async () => {
    const s = await setup();
    const t = await s.token('Teufel');
    const charId = await s.sheet('Teufel', { ac: 15, dmgResist: 'Feuer, Gift', dmgImmune: '' });
    await s.g.act({ type: 'token.update', id: t.id, characterId: charId }, up('token'));
    expect(await s.seen(t.id)).not.toHaveProperty('ac');
    await s.know([t.id], { ac: true, defense: true });
    expect(await s.seen(t.id)).toMatchObject({ ac: 15, defenses: { resist: ['fire', 'poison'] } });
    const live = s.p.next(
      (m) => up('token')(m) && item<Token>(m).id === t.id && item<Token>(m).ac === 17,
    );
    s.g.send({ type: 'character.update', id: charId, values: { ac: 17 } } as never);
    await live;
  });

  it('verbirgt Name und Bild überall: Figur, Kampfleiste, Protokoll, Fehler', async () => {
    const s = await setup();
    const NAME = 'Strahd';
    await s.g.act(
      { type: 'knowledge.defaults', knowledge: { name: false, image: false } },
      up('adventure'),
    );
    const charId = await s.sheet(NAME, { ac: 12 });
    const t = await s.token(NAME);
    expect(t.knowledge).toMatchObject({ name: false, image: false });
    await s.g.act({ type: 'token.update', id: t.id, characterId: charId }, up('token'));
    await s.g.act({ type: 'token.update', id: t.id, hp: 20, hpMax: 20 }, up('token'));
    const fight = await s.g.act(
      {
        type: 'combat.add',
        entries: [{ name: `${NAME} 2`, tokenId: t.id, characterId: charId, hidden: false }],
      } as never,
      (m) => m.type === 'combat',
    );
    const ids = (fight as Extract<ServerMessage, { type: 'combat' }>).state.combatants.map(
      (c) => c.id,
    );
    await s.g.act({ type: 'combat.roll', ids }, isMessage);
    // Angriff des Spielers auf den Unbekannten, Wurf und Schaden der SL als Unbekannter.
    const hero = await s.sheet('Ada', { hp: 9 }, s.alexId);
    await s.p.act(
      {
        type: 'dice.roll',
        expression: '1d20+20',
        label: 'Schwert',
        as: hero,
        attack: { targetIds: [t.id], damage: '1d6' },
      } as never,
      (m) => m.type === 'message' && Boolean(m.item.attack),
    );
    await s.g.act({ type: 'dice.roll', expression: '1d20', as: charId } as never, isMessage);
    await s.g.act({ type: 'chat.send', text: 'Guten Abend', as: t.id } as never, isMessage);
    await s.g.act({ type: 'token.hpDelta', ids: [t.id], delta: -5 } as never, () => true);
    await s.settle();
    const fresh = await s.connect(s.alex);
    const log = await s.alex.get(`/api/adventures/${s.adv.id}/log`);
    const stats = await s.alex.get(`/api/adventures/${s.adv.id}/stats`);
    expect(leaks(s.p.messages, NAME)).toEqual([]);
    for (const x of [fresh.state, log.json, stats.json])
      expect(JSON.stringify(x)).not.toContain(NAME);
    expect(fresh.state.combat.combatants[0]!.name).toBe(UNKNOWN_NAME);
    const names = fresh.state.messages.map((m) => m.characterName);
    expect(names).toContain(UNKNOWN_NAME);
    const attack = fresh.state.messages.find((m) => m.attack)!.attack!;
    expect(attack.targets[0]).toMatchObject({ name: UNKNOWN_NAME, ac: null });
    expect(attack.targets[0]).not.toHaveProperty('unknown');
    expect(JSON.stringify(fresh.state)).not.toContain('masked');
    // Die SL liest weiter den echten Namen.
    expect(JSON.stringify((await s.connect(s.gm)).state.messages)).toContain(NAME);

    // Gelöschte Figur: alte Zeilen bleiben unbekannt.
    await s.g.act({ type: 'token.delete', id: t.id }, (m) => m.type === 'remove');
    expect(JSON.stringify((await s.connect(s.alex)).state.messages)).not.toContain(NAME);
  });

  it('zeigt den Namen nach der Freigabe sofort, auch in der Kampfleiste', async () => {
    const s = await setup();
    const t = await s.token('Vampir');
    await s.know([t.id], { name: false });
    await s.g.act(
      {
        type: 'combat.add',
        entries: [{ name: 'Vampir', tokenId: t.id, characterId: null, hidden: false }],
      } as never,
      (m) => m.type === 'combat',
    );
    s.g.send({ type: 'combat.start' });
    await s.settle();
    const combat = s.p.next((m) => m.type === 'combat' && m.state.combatants[0]?.name === 'Vampir');
    s.g.send({ type: 'knowledge.set', ids: [t.id], knowledge: { name: true } });
    await combat;
    expect((await s.seen(t.id)).name).toBe('Vampir');
  });

  it('verbirgt nichts an Figuren mit Besitzer und bei Verbündeten', async () => {
    const s = await setup();
    await s.g.act({ type: 'knowledge.defaults', knowledge: { name: false } }, up('adventure'));
    const own = await s.token('Ada', { ownerPlayerId: s.alexId });
    const friend = await s.token('Wache', { stance: 'friend' });
    const foe = await s.token('Räuber', { stance: 'foe' });
    expect((await s.seen(own.id)).name).toBe('Ada');
    expect((await s.seen(friend.id)).name).toBe('Wache');
    expect((await s.seen(foe.id)).name).toBe(UNKNOWN_NAME);
  });

  it('verrät Namen nicht durch geratene Eingaben eines Spielers', async () => {
    const s = await setup();
    const t = await s.token('Mimic');
    await s.know([t.id], { name: false });
    const pc = await s.sheet('Mimic', { hp: 5 }, s.alexId);
    await s.p.act({ type: 'chat.send', text: 'Ist das ein Mimic?', as: pc } as never, isMessage);
    const m = (await s.connect(s.alex)).state.messages.at(-1)!;
    expect(m).toMatchObject({ text: 'Ist das ein Mimic?', characterName: 'Mimic' });
  });

  it('nur die SL ändert das Wissen; Spieler erfahren die Voreinstellung nicht', async () => {
    const s = await setup();
    const t = await s.token('Troll');
    await s.p.act(
      { type: 'knowledge.set', ids: [t.id], knowledge: { ac: true } },
      (m) => m.type === 'error',
    );
    await s.p.act(
      { type: 'knowledge.defaults', knowledge: { ac: true } },
      (m) => m.type === 'error',
    );
    expect(s.p.state.adventure).not.toHaveProperty('foeKnowledge');
  });

  it('hält den Namen im Kampf verborgen, wenn die Figur gelöscht wird', async () => {
    const s = await setup();
    const t = await s.token('Lich');
    await s.know([t.id], { name: false });
    const entry = { name: 'Lich', tokenId: t.id, characterId: null, hidden: false };
    await s.g.act({ type: 'combat.add', entries: [entry] }, (m) => m.type === 'combat');
    await s.g.act({ type: 'combat.start' }, (m) => m.type === 'combat');
    await s.g.act({ type: 'token.delete', id: t.id }, (m) => m.type === 'remove');
    await s.settle();
    const { combat } = (await s.connect(s.alex)).state;
    expect(combat.combatants[0]!.name).toBe(UNKNOWN_NAME);
    expect(combat.combatants[0]).not.toHaveProperty('unknown');
    const first = s.p.messages.findIndex((m) => m.type === 'combat');
    expect(leaks(s.p.messages.slice(first), 'Lich')).toEqual([]);
  });

  it('entscheidet je Figur: freigegebener Goblin neben unbekanntem', async () => {
    const s = await setup();
    const known = await s.token('Goblin');
    const other = await s.token('Goblin 2');
    await s.know([other.id], { name: false });
    for (const as of [known.id, other.id])
      await s.g.act({ type: 'chat.send', text: 'Goblin 2 ruft', as }, isMessage);
    const said = (await s.connect(s.alex)).state.messages.slice(-2);
    expect(said.map((m) => m.characterName)).toEqual(['Goblin', UNKNOWN_NAME]);
    expect(said.map((m) => m.text)).toEqual(['Goblin 2 ruft', 'Goblin 2 ruft']);
  });

  it('nennt in Fehlermeldungen keinen unbekannten Namen', async () => {
    const s = await setup();
    const foe = await s.token('Hexe', { x: 2000 });
    await s.know([foe.id], { name: false });
    const pc = await s.sheet('Ada', { hp: 5 }, s.alexId);
    const mine = await s.token('Ada', { ownerPlayerId: s.alexId });
    await s.g.act({ type: 'token.update', id: mine.id, characterId: pc }, up('token'));
    const err = await s.p.act(
      {
        type: 'dice.roll',
        expression: '1d20',
        as: pc,
        attack: { targetIds: [foe.id], range: { melee: 1.5 } },
      } as never,
      (m) => m.type === 'error',
    );
    expect(err).toMatchObject({ code: 'outOfReach', params: { name: UNKNOWN_NAME } });
  });

  it('Packen: Name des Ziels bleibt verborgen, auch wenn der Charakter ebenso heißt', async () => {
    const s = await setup();
    const foe = await s.token('Strahd', { x: 150 });
    await s.know([foe.id], { name: false });
    const pc = await s.sheet('Strahd', { hp: 5 }, s.alexId);
    const mine = await s.token('Strahd', { ownerPlayerId: s.alexId });
    await s.g.act({ type: 'token.update', id: mine.id, characterId: pc }, up('token'));
    const added = (await s.g.act(
      {
        type: 'combat.add',
        entries: [{ name: 'Strahd', tokenId: mine.id, characterId: pc, hidden: false }],
      },
      (m) => m.type === 'combat',
    )) as Extract<ServerMessage, { type: 'combat' }>;
    expect(added.state.combatants).toHaveLength(1);
    await s.g.act(
      { type: 'combat.start' },
      (m) => m.type === 'combat' && m.state.currentId !== null,
    );
    await s.p.act(
      { type: 'combat.maneuver', maneuver: 'grapple', targetId: foe.id } as never,
      (m) => m.type === 'message' && m.item.i18n?.params['target'] !== undefined,
    );
    const rows = (await s.connect(s.alex)).state.messages.slice(-3);
    expect(rows.map((m) => m.characterName)).toEqual(['Strahd', UNKNOWN_NAME, null]);
    expect(rows[2]).toMatchObject({
      text: '',
      i18n: { params: { name: 'Strahd', target: UNKNOWN_NAME } },
    });
  });
});
