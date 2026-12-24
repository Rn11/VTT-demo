import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Combat, Combatant, ServerMessage } from '@vtt/shared';
import { advance, retreat, sortCombatants } from '../src/combat';
import { endTurnSaves, type ConditionCtx } from '../src/conditions';
import type { NewMessage } from '../src/actions';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

let srv: Server;
const open: Client[] = [];
const connect = async (...args: Parameters<typeof Client.connect>) => {
  const c = await Client.connect(...args);
  open.push(c);
  return c;
};

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const isCombat = (m: ServerMessage) => m.type === 'combat';
const isError = (m: ServerMessage) => m.type === 'error';
const stateOf = (m: ServerMessage): Combat => (m.type === 'combat' ? m.state : (null as never));

const entry = (id: string, initiative: number | null, rounds: number[] = []): Combatant => ({
  id,
  name: id,
  tokenId: null,
  characterId: null,
  initiative,
  hidden: false,
  effects: rounds.map((r, i) => ({ id: `${id}${i}`, name: `E${i}`, rounds: r })),
});

describe('Initiative-Logik', () => {
  it('sortiert absteigend, ohne Wert zuletzt, stabil bei Gleichstand', () => {
    const list = [entry('a', 5), entry('b', null), entry('c', 12), entry('d', 5)];
    expect(sortCombatants(list).map((c) => c.id)).toEqual(['c', 'a', 'd', 'b']);
  });

  it('zählt Runden hoch und lässt Effekte zu Beginn des eigenen Zugs ablaufen', () => {
    const start: Combat = {
      active: true,
      round: 1,
      currentId: 'a',
      combatants: [entry('a', 10), entry('b', 5, [1, 2])],
    };
    const r1 = advance(start);
    expect(r1.combat.currentId).toBe('b');
    expect(r1.expired.map((e) => e.effect)).toEqual(['E0']);
    expect(r1.combat.combatants[1]!.effects).toEqual([{ id: 'b1', name: 'E1', rounds: 1 }]);
    const r2 = advance(r1.combat);
    expect([r2.combat.currentId, r2.combat.round]).toEqual(['a', 2]);
    expect(retreat(r2.combat)).toMatchObject({ currentId: 'b', round: 1 });
  });

  it('überspringt gefallene Teilnehmer, auch über das Rundenende', () => {
    const combat: Combat = {
      active: true,
      round: 1,
      currentId: 'a',
      combatants: [entry('a', 15), entry('b', 10), entry('c', 5)],
    };
    const down = (c: Combatant) => c.id === 'b';
    expect(advance(combat, down).combat).toMatchObject({ currentId: 'c', round: 1 });
    const last = { ...combat, currentId: 'c' };
    const wrapDown = (c: Combatant) => c.id === 'a';
    expect(advance(last, wrapDown).combat).toMatchObject({ currentId: 'b', round: 2 });
    // Alle gefallen: normal weiter statt hängen bleiben.
    expect(advance(combat, () => true).combat.currentId).toBe('b');
    // Kampfbeginn: erster nicht gefallener.
    const fresh = { ...combat, currentId: null, round: 0 };
    expect(advance(fresh, (c) => c.id === 'a').combat).toMatchObject({ currentId: 'b', round: 1 });
  });
});

describe('Kampf', () => {
  it('verbirgt verdeckte Gegner vor Spielern und prüft Rechte', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    expect(a.state.combat.combatants).toEqual([]);

    const created = await a.act(
      { type: 'character.create', name: 'Grimm', templateId: 'dnd5e', ownerPlayerId: null },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    const grimm = created.type === 'upsert' ? created.item.id : '';

    const seenByPlayer = a.next(isCombat);
    const added = await g.act(
      {
        type: 'combat.add',
        entries: [
          { name: 'Grimm', tokenId: null, characterId: grimm, hidden: false, initiative: null },
          {
            name: 'Ork im Schatten',
            tokenId: null,
            characterId: null,
            hidden: true,
            initiative: 20,
          },
        ],
      },
      isCombat,
    );
    expect(stateOf(added).combatants.map((c) => c.name)).toEqual(['Ork im Schatten', 'Grimm']);
    const playerView = stateOf(await seenByPlayer);
    expect(playerView.combatants.map((c) => c.name)).toEqual(['Grimm']);
    expect(JSON.stringify(playerView)).not.toContain('Ork im');

    // Der Ork ist zuerst dran: Spieler sehen niemanden am Zug.
    const startP = a.next(isCombat);
    await g.act({ type: 'combat.start' }, isCombat);
    const started = stateOf(await startP);
    expect([started.active, started.round, started.currentId]).toEqual([true, 1, null]);

    // Spieler dürfen weder fremde Züge beenden noch Teilnehmer anlegen.
    expect((await a.act({ type: 'combat.next' }, isError)).type).toBe('error');
    expect(
      (
        await a.act(
          {
            type: 'combat.add',
            entries: [{ name: 'X', tokenId: null, characterId: null, hidden: false }],
          },
          isError,
        )
      ).type,
    ).toBe('error');
    const ork = stateOf(added).combatants[0]!.id;
    expect((await a.act({ type: 'combat.roll', ids: [ork] }, isError)).type).toBe('error');

    // Verdeckter Initiativwurf landet nicht beim Spieler.
    const before = a.messages.length;
    await g.act({ type: 'combat.roll', ids: [ork] }, isCombat);
    const leaked = (await a.settle(before)).filter((m) => m.type === 'message');
    expect(leaked).toEqual([]);

    // Eigenen Charakter würfeln (Bogen: d20+Initiative) und eigenen Zug weitergeben.
    await g.act({ type: 'combat.update', id: ork, initiative: 30 }, isCombat);
    await g.act({ type: 'combat.next' }, isCombat);
    const own = playerView.combatants[0]!.id;
    const rolled = await a.act({ type: 'combat.roll', ids: [own] }, (m) => m.type === 'message');
    expect(rolled.type === 'message' && rolled.item.roll?.expression).toMatch(/^d20/);
    // Kein zweiter Versuch für Spieler.
    expect((await a.act({ type: 'combat.roll', ids: [own] }, isError)).type).toBe('error');
    const passed = await a.act({ type: 'combat.next' }, isCombat);
    expect(stateOf(passed).round).toBe(2);
  });

  it('meldet abgelaufene Effekte, verdeckte nur der Spielleitung', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const added = await g.act(
      {
        type: 'combat.add',
        entries: [
          { name: 'Held', tokenId: null, characterId: null, hidden: false, initiative: 10 },
          { name: 'Geist', tokenId: null, characterId: null, hidden: true, initiative: 5 },
        ],
      },
      isCombat,
    );
    const [held, geist] = stateOf(added).combatants.map((c) => c.id);
    await g.act({ type: 'combat.start' }, isCombat);
    await g.act({ type: 'combat.effect.add', id: held!, name: 'Vergiftet', rounds: 1 }, isCombat);
    await g.act({ type: 'combat.effect.add', id: geist!, name: 'Gebannt', rounds: 1 }, isCombat);

    const before = a.messages.length;
    const gmSaw = g.next((m) => m.type === 'message');
    await g.act({ type: 'combat.next' }, isCombat); // Geist ist dran
    expect((await gmSaw).type === 'message').toBe(true);
    const ended = a.next((m) => m.type === 'message' && m.item.text.includes('Vergiftet'));
    await g.act({ type: 'combat.next' }, isCombat); // Held ist dran
    const endedMsg = await ended;
    expect(endedMsg.type === 'message' && endedMsg.item.i18n).toEqual({
      key: 'logEffectEnded',
      params: { effect: 'Vergiftet', name: 'Held' },
    });
    const playerMsgs = (await a.settle(before)).filter((m) => m.type === 'message');
    expect(JSON.stringify(playerMsgs)).not.toContain('Gebannt');

    const done = await g.act({ type: 'combat.end' }, isCombat);
    expect(stateOf(done).combatants).toEqual([]);
  });
});

describe('Wiederholung der Rettung am Zugende', () => {
  const held = (dc: number): Combat => ({
    active: true,
    round: 1,
    currentId: 'a',
    combatants: [
      {
        ...entry('a', 10),
        effects: [
          {
            id: 'e1',
            name: 'Halten',
            rounds: 10,
            condition: 'paralyzed',
            save: { ability: 'wis', dc },
          },
          { id: 'e2', name: 'Segen', rounds: 3 },
        ],
      },
    ],
  });
  const ctx = (posted: NewMessage[]): ConditionCtx => ({
    // Kein Abenteuer gespeichert: Es gilt der Regelstand 2014.
    db: { prepare: () => ({ get: () => undefined }) } as never,
    rooms: { combatantSecret: () => false } as never,
    advId: 'x',
    post: (m) => {
      posted.push(m);
      return undefined;
    },
  });

  it('beendet den Effekt bei Erfolg und meldet den Wurf', () => {
    const posted: NewMessage[] = [];
    const next = endTurnSaves(ctx(posted), held(15), () => 20);
    expect(next.combatants[0]!.effects.map((e) => e.id)).toEqual(['e2']);
    expect(posted).toHaveLength(1);
    expect(posted[0]!.i18n).toMatchObject({ key: 'logSaveRepeatOk', params: { dc: 15 } });
    expect(posted[0]!.roll!.total).toBe(20);
  });

  it('lässt den Effekt bei Misserfolg stehen', () => {
    const posted: NewMessage[] = [];
    const start = held(15);
    const next = endTurnSaves(ctx(posted), start, () => 1);
    expect(next).toBe(start);
    expect(posted[0]!.i18n!.key).toBe('logSaveRepeatFail');
  });
});
