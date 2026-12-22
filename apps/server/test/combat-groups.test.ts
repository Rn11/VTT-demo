import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ClientMessage, Combat, Combatant, ServerMessage, Token } from '@vtt/shared';
import { advance, retreat, sortCombatants } from '../src/combat';
import { stampTurn } from '../src/combatGroups';
import { visibleCombat } from '../src/visibility';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

const entry = (
  id: string,
  initiative: number | null,
  extra: Partial<Combatant> = {},
): Combatant => ({
  id,
  name: id,
  tokenId: null,
  characterId: null,
  initiative,
  hidden: false,
  effects: [],
  ...extra,
});
const running = (combatants: Combatant[], currentId: string, round = 1): Combat => ({
  active: true,
  round,
  currentId,
  combatants,
});
const player = { role: 'player' as const, playerId: 'p', name: 'Ada' };

describe('Gemeinsamer Zug', () => {
  const g = { group: 'g' };
  const fx = { effects: [{ id: 'e', name: 'Gift', rounds: 1 }] };

  it('hält Gruppen bei Gleichstand beisammen', () => {
    const list = [entry('a', 10, g), entry('x', 10), entry('b', 10, g), entry('y', 12)];
    expect(sortCombatants(list).map((c) => c.id)).toEqual(['y', 'a', 'b', 'x']);
  });

  it('startet und beendet den Zug für alle Mitglieder', () => {
    const list = [
      entry('x', 15),
      entry('a', 10, { ...g, ...fx, action: 'other' }),
      entry('b', 10, { ...g, reaction: true, moved: 6 }),
      entry('y', 5),
    ];
    const first = advance(running(list, 'x'));
    expect(first.combat.currentId).toBe('a');
    expect(first.acting.map((c) => c.id)).toEqual(['a', 'b']);
    expect(first.expired.map((e) => e.effect)).toEqual(['Gift']);
    expect(first.combat.combatants[1]!.action).toBeUndefined();
    expect(first.combat.combatants[2]).toMatchObject({ moved: 0 });
    expect(first.combat.combatants[2]!.reaction).toBeUndefined();
    const second = advance({ ...first.combat, currentId: 'b' });
    expect(second.combat).toMatchObject({ currentId: 'y', round: 1 });
    expect(retreat(second.combat).currentId).toBe('a');
  });

  it('lässt gefallene Mitglieder aus und überspringt nur ganz gefallene Gruppen', () => {
    const list = [entry('x', 15), entry('a', 10, { ...g, ...fx }), entry('b', 10, g)];
    const one = advance(running(list, 'x'), (c) => c.id === 'a');
    expect(one.combat.currentId).toBe('b');
    expect(one.expired).toEqual([]);
    const all = advance(running(list, 'x'), (c) => c.group === 'g');
    expect(all.combat).toMatchObject({ currentId: 'x', round: 2 });
  });

  it('beendet die Überraschung erst mit dem eigenen Zug', () => {
    const list = [entry('x', 15), entry('a', 10, { surprised: true })];
    const own = advance(running(list, 'x'));
    expect(own.combat.combatants[1]!.surprised).toBe(true);
    expect(advance(own.combat).combat.combatants[1]!.surprised).toBeUndefined();
  });
});

describe('Sicht der Spieler auf Gruppen und Timer', () => {
  it('zeigt statt des verdeckten Mitglieds ein sichtbares, nie ein gefallenes', () => {
    const list = [
      entry('a', 10, { group: 'g', hidden: true }),
      entry('b', 10, { group: 'g', tokenId: 'tb' }),
      entry('c', 10, { group: 'g', tokenId: 'tc' }),
    ];
    const combat = running(list, 'a');
    const seen = visibleCombat(player, combat, undefined, (id) => id === 'tb');
    expect(seen.combatants.map((c) => c.id)).toEqual(['b', 'c']);
    expect(seen.currentId).toBe('c');
    expect(visibleCombat(player, combat, undefined, () => true).currentId).toBeNull();
  });

  it('verschweigt den Zeitstempel verdeckter Züge', () => {
    const combat = {
      ...running([entry('a', 9, { hidden: true }), entry('b', 5)], 'a'),
      turnSeconds: 60,
      turnStartedAt: 7,
    };
    expect(visibleCombat(player, combat)).not.toHaveProperty('turnStartedAt');
    expect(visibleCombat(player, { ...combat, currentId: 'b' }).turnStartedAt).toBe(7);
  });

  it('stempelt nur neue Züge', () => {
    const list = [entry('a', 9, { group: 'g' }), entry('b', 9, { group: 'g' }), entry('c', 5)];
    const before = { ...running(list, 'a'), turnSeconds: 60, turnStartedAt: 100 };
    expect(stampTurn(before, { ...before, currentId: 'b' }, 500).turnStartedAt).toBe(100);
    expect(stampTurn(before, { ...before, currentId: 'c' }, 500).turnStartedAt).toBe(500);
    expect(stampTurn(before, { ...before, turnSeconds: 0 }, 500).turnStartedAt).toBeUndefined();
  });
});

describe('Gruppeninitiative und Überraschung auf dem Server', () => {
  let srv: Server;
  let gm: Client;
  let ada: Client;
  let adaId: string;
  let sceneId: string;
  const isCombat = (m: ServerMessage) => m.type === 'combat';
  const isError = (m: ServerMessage) => m.type === 'error';

  beforeEach(async () => {
    srv = await startServer();
    const agent = await setupGm(srv.base);
    const adv = await createAdventure(agent);
    gm = await Client.connect(srv.base, adv.id, agent);
    const p = await joinPlayer(srv.base, adv.inviteToken, 'Ada');
    ada = await Client.connect(srv.base, adv.id, p);
    adaId = ada.state.me.playerId!;
    const made = await gm.act(
      { type: 'scene.create', name: 'Halle' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    sceneId = made.type === 'upsert' ? made.item.id : '';
    gm.send({ type: 'fog.update', sceneId, enabled: false });
  });
  afterEach(async () => {
    gm.close();
    ada.close();
    await srv.close();
  });

  const combatAfter = async (msg: ClientMessage, who = gm): Promise<Combat> => {
    const answer = gm.next(isCombat);
    who.send(msg);
    const m = await answer;
    return m.type === 'combat' ? m.state : (null as never);
  };
  const failure = async (msg: ClientMessage, who: Client): Promise<string | undefined> => {
    const m = await who.act(msg, isError);
    return m.type === 'error' ? m.code : undefined;
  };
  const makeToken = async (name: string, ownerPlayerId: string | null = null): Promise<Token> => {
    const m = await gm.act(
      {
        type: 'token.create',
        sceneId,
        name,
        assetId: null,
        color: '#aa3333',
        x: 200,
        y: 200,
        size: 1,
        hidden: false,
        ownerPlayerId,
      },
      (x) => x.type === 'upsert' && x.kind === 'token',
    );
    return m.type === 'upsert' && m.kind === 'token' ? m.item : (null as never);
  };
  const add = (toks: Token[]) =>
    combatAfter({
      type: 'combat.add',
      entries: toks.map((t) => ({
        name: t.name,
        tokenId: t.id,
        characterId: null,
        hidden: false,
      })),
    });

  it('gruppiert gleichartige NSC, würfelt einmal und lässt sie gemeinsam ziehen', async () => {
    await combatAfter({ type: 'combat.settings', groupNpcs: true });
    const toks = [await makeToken('Goblin'), await makeToken('Goblin 2'), await makeToken('Ork')];
    const mine = await makeToken('Goblin 3', adaId);
    let c = await add([...toks, mine]);
    const by = (name: string) => c.combatants.find((x) => x.name === name)!;
    expect(by('Goblin').group).toBeTruthy();
    expect(by('Goblin 2').group).toBe(by('Goblin').group);
    expect(by('Ork').group).not.toBe(by('Goblin').group);
    expect(by('Goblin 3').group).toBeUndefined();

    const mark = gm.messages.length;
    c = await combatAfter({ type: 'combat.roll', ids: [by('Goblin').id, by('Goblin 2').id] });
    expect(by('Goblin').initiative).not.toBeNull();
    expect(by('Goblin 2').initiative).toBe(by('Goblin').initiative);
    const rolls = gm.messages.slice(mark).filter((m) => m.type === 'message');
    expect(rolls).toHaveLength(1);

    c = await combatAfter({ type: 'combat.update', id: by('Goblin 2').id, initiative: 30 });
    expect(by('Goblin').initiative).toBe(30);
    c = await combatAfter({ type: 'combat.start' });
    expect(c.currentId).toBe(by('Goblin').id);
    c = await combatAfter({ type: 'combat.focus', id: by('Goblin 2').id });
    expect(c.currentId).toBe(by('Goblin 2').id);
    expect(await failure({ type: 'combat.focus', id: by('Ork').id }, gm)).toBe('forbidden');
    const ungroup = { type: 'combat.ungroup', id: by('Goblin').id } as const;
    expect(await failure(ungroup, gm)).toBe('groupOnTurn');
    expect(await failure({ type: 'combat.settings', groupNpcs: false }, gm)).toBe('groupOnTurn');
    c = await combatAfter({ type: 'combat.remove', id: by('Goblin 2').id });
    expect(c.currentId).toBe(by('Goblin').id);
    c = await combatAfter({ type: 'combat.ungroup', id: by('Goblin').id });
    expect(by('Goblin').group).toBeUndefined();
    c = await combatAfter({ type: 'combat.end' });
    expect(c).toMatchObject({ active: false, combatants: [], groupNpcs: true });
  });

  it('sperrt überraschte Spieler bis zum Ende ihres Zugs', async () => {
    const tok = await makeToken('Ada', adaId);
    let c = await add([tok]);
    const id = c.combatants[0]!.id;
    await combatAfter({ type: 'combat.surprise', ids: [id], on: true });
    await combatAfter({ type: 'combat.start' });
    const step = { type: 'token.move', id: tok.id, x: 270, y: 200 } as const;
    expect(await failure(step, ada)).toBe('surprised');
    expect(await failure({ type: 'combat.standard', action: 'dodge' }, ada)).toBe('surprised');
    c = await combatAfter({ type: 'combat.next' }, ada);
    expect(c.combatants[0]!.surprised).toBeUndefined();
    const moved = gm.next((m) => m.type === 'upsert' && m.kind === 'token' && m.item.x === 270);
    ada.send(step);
    await moved;
  });

  it('nimmt Einstellungen nur von der Spielleitung', async () => {
    expect(await failure({ type: 'combat.settings', turnSeconds: 60 }, ada)).toBe('forbidden');
    const c = await combatAfter({ type: 'combat.settings', turnSeconds: 60 });
    expect(c.turnSeconds).toBe(60);
    expect(c.turnStartedAt).toBeUndefined();
  });
});
