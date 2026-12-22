import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ClientMessage, Combat, Combatant, Encounter, ServerMessage } from '@vtt/shared';
import { advance, advanceFrom, delayTurn, sortCombatants } from '../src/combat';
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
const ids = (c: Combat) => c.combatants.map((x) => x.id);
const nobody = () => false;

describe('Zug verzögern', () => {
  const poison = { effects: [{ id: 'e', name: 'Gift', rounds: 2 }] };

  it('rückt hinter den Nächsten und setzt den Zug dort ohne neuen Zugbeginn fort', () => {
    const list = [entry('a', 20, { ...poison, reaction: true }), entry('b', 15), entry('c', 10)];
    const first = delayTurn(running(list, 'a'), nobody)!;
    expect(ids(first.combat)).toEqual(['b', 'a', 'c']);
    expect(first.combat).toMatchObject({ currentId: 'b', round: 1 });
    expect(first.combat.combatants[1]).toMatchObject({ initiative: 15, delayed: true });
    expect(first.acting.map((c) => c.id)).toEqual(['b']);

    const back = advance(first.combat);
    expect(back.combat).toMatchObject({ currentId: 'a', round: 1 });
    expect(back.acting).toEqual([]);
    // Effekt zählt nicht doppelt, verbrauchte Reaktion bleibt verbraucht.
    expect(back.combat.combatants[1]).toMatchObject({
      reaction: true,
      effects: [{ rounds: 2 }],
    });
    const after = advance(back.combat);
    expect(after.combat.currentId).toBe('c');
    expect(after.combat.combatants[1]!.delayed).toBeUndefined();
  });

  it('lässt sich wiederholen, aber nicht über das Rundenende hinaus', () => {
    const list = [entry('a', 20), entry('b', 15), entry('c', 10)];
    const one = delayTurn(running(list, 'a'), nobody)!;
    const two = delayTurn(advance(one.combat).combat, nobody)!;
    expect(ids(two.combat)).toEqual(['b', 'c', 'a']);
    expect(two.combat.currentId).toBe('c');
    const last = advance(two.combat).combat;
    expect(last.currentId).toBe('a');
    expect(delayTurn(last, nobody)).toBeNull();
    // Neue Runde: Zug beginnt wieder normal.
    expect(advance(last).combat).toMatchObject({ currentId: 'b', round: 2 });
  });

  it('beendet die Überraschung nicht vorzeitig', () => {
    const list = [entry('a', 20, { surprised: true }), entry('b', 15)];
    const res = delayTurn(running(list, 'a'), nobody)!;
    expect(res.combat.combatants[1]!.surprised).toBe(true);
  });

  it('überspringt Gefallene und nimmt Begleiter mit', () => {
    const list = [
      entry('a', 20, { characterId: 'ada' }),
      entry('wolf', 20, { follows: 'ada' }),
      entry('tot', 15),
      entry('c', 10),
    ];
    const down = (c: Combatant) => c.id === 'tot';
    const res = delayTurn(running(list, 'a'), down)!;
    expect(ids(res.combat)).toEqual(['tot', 'c', 'a', 'wolf']);
    expect(res.combat.currentId).toBe('c');
    expect(delayTurn(running(list, 'wolf'), down)).toBeNull();
    // Dahinter nur eigene Begleiter und Gefallene: kein späterer Platz.
    expect(delayTurn(running(list.slice(0, 3), 'a'), down)).toBeNull();
  });

  it('verschiebt eine Gruppe gemeinsam', () => {
    const g = { group: 'g' };
    const list = [entry('a', 20, g), entry('b', 20, g), entry('c', 10)];
    expect(ids(delayTurn(running(list, 'b'), nobody)!.combat)).toEqual(['c', 'a', 'b']);
  });

  it('Verstärkung verschiebt den Platz einer verschwundenen Figur nicht', () => {
    const list = [entry('a', 20), entry('b', 15), entry('weg', 10), entry('c', 5)];
    const after = running([entry('neu', 25), list[0]!, list[1]!, list[3]!], 'weg');
    expect(advanceFrom(running(list, 'weg'), after, nobody).combat.currentId).toBe('c');
  });

  it('stellt sich hinter den Hort, obwohl der Gleichstände verliert', () => {
    const list = [entry('a', 22), entry('hort', 20, { lair: {} }), entry('b', 19)];
    expect(ids(delayTurn(running(list, 'a'), nobody)!.combat)).toEqual(['hort', 'a', 'b']);
  });
});

it('Hort steht bei Gleichstand hinten, Inhalt und Verstärkung bleiben bei der SL', () => {
  const lair = entry('hort', 20, { lair: { last: 'Beben' } });
  const list = sortCombatants([lair, entry('a', 20), entry('b', 5)]);
  expect(list.map((c) => c.id)).toEqual(['a', 'hort', 'b']);
  const wave = { id: 'r', round: 3, sceneId: 's', group: {} as Encounter['groups'][number] };
  for (const currentId of ['a', 'weg']) {
    const seen = visibleCombat(
      { role: 'player', playerId: 'p', name: 'Ada' },
      { ...running(list, currentId), reinforcements: [wave] },
    );
    expect(seen.reinforcements).toBeUndefined();
    expect(JSON.stringify(seen)).not.toContain('Beben');
  }
});

let srv: Server;
const open: Client[] = [];
beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const combatOf = (m: ServerMessage): Combat | null => (m.type === 'combat' ? m.state : null);

/** SL + Spieler Alex mit Figur Ada (Initiative 25). */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const sceneId = g.state.adventure.activeSceneId!;
  g.send({ type: 'fog.update', sceneId, enabled: false });
  const tok = await g.act(
    {
      type: 'token.create',
      sceneId,
      name: 'Ada',
      assetId: null,
      color: '#3366aa',
      x: 200,
      y: 200,
      size: 1,
      hidden: false,
      ownerPlayerId: a.state.me.playerId!,
    },
    (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === 'Ada',
  );
  const tokenId = tok.type === 'upsert' ? tok.item.id : '';
  /** Nachricht schicken und den Kampfstand der SL abwarten. */
  const act = async (msg: ClientMessage, ok: (c: Combat) => boolean = () => true, by = g) => {
    const seen = g.next((m) => !!combatOf(m) && ok(combatOf(m)!));
    by.send(msg);
    return combatOf(await seen)!;
  };
  const fails = (by: Client, msg: ClientMessage, code: string) =>
    expect(by.act(msg, (m) => m.type === 'error')).resolves.toMatchObject({ code });
  await act({
    type: 'combat.add',
    entries: [
      { name: 'Ada', tokenId, characterId: null, hidden: false, initiative: 25 },
      { name: 'Ork', tokenId: null, characterId: null, hidden: false, initiative: 5 },
    ],
  });
  return { g, a, sceneId, act, fails };
}

const names = (c: Combat) => c.combatants.map((x) => x.name);
const current = (c: Combat) => c.combatants.find((x) => x.id === c.currentId)?.name;

describe('Hausregel am Tisch', () => {
  it('gilt erst nach Freigabe, nur für den eigenen, unberührten Zug', async () => {
    const { g, a, act, fails } = await setup();
    await act({ type: 'combat.start' }, (c) => c.active);
    await fails(a, { type: 'combat.delay' }, 'delayOff');
    await fails(a, { type: 'combat.settings', delayTurns: true }, 'forbidden');
    await act({ type: 'combat.settings', delayTurns: true }, (c) => !!c.delayTurns);
    // Hinter Verdeckten landet man nicht: Die neue Initiative verriete sie.
    await act({
      type: 'combat.add',
      entries: [{ name: 'Goblin', tokenId: null, characterId: null, hidden: true, initiative: 17 }],
    });
    await act({ type: 'combat.dash', on: true }, (c) => !!c.combatants[0]!.dash);
    await fails(a, { type: 'combat.delay' }, 'delayBegun');
    await act({ type: 'combat.dash', on: false }, (c) => !c.combatants[0]!.dash);
    const delayed = await act({ type: 'combat.delay' }, (c) => current(c) === 'Goblin', a);
    expect(names(delayed)).toEqual(['Goblin', 'Ork', 'Ada']);
    expect(delayed.combatants[2]!.initiative).toBe(5);
    await act({ type: 'combat.next' }, (c) => current(c) === 'Ork');
    await fails(a, { type: 'combat.delay' }, 'forbidden');
    await act({ type: 'combat.next' }, (c) => current(c) === 'Ada');
    await fails(g, { type: 'combat.delay' }, 'delayLast');
    // Einstellung überdauert das Kampfende.
    const ended = await act({ type: 'combat.end' }, (c) => !c.active);
    expect(ended.delayTurns).toBe(true);
  });
});

describe('Hortaktion', () => {
  it('handelt bei 20, einmal je Runde und nie zweimal gleich; Spieler erfahren nichts', async () => {
    const { g, a, act, fails } = await setup();
    const since = a.messages.length;
    const on = await act({ type: 'combat.lair', on: true }, (c) => c.combatants.length === 3);
    expect(names(on)).toEqual(['Ada', 'Hort', 'Ork']);
    await act({ type: 'combat.start' }, (c) => c.active);
    await fails(g, { type: 'combat.lairAction', option: 'Beben' }, 'lairNotOnTurn');
    await act({ type: 'combat.next' }, (c) => current(c) === 'Hort');
    await act(
      { type: 'combat.lairAction', option: 'Beben' },
      (c) => c.combatants[1]!.lair?.used === 'Beben',
    );
    await fails(g, { type: 'combat.lairAction', option: 'Lava' }, 'lairSpent');
    await fails(a, { type: 'combat.lairAction', option: 'Lava' }, 'forbidden');
    const frames = JSON.stringify(await a.settle(since));
    expect(frames).not.toContain('Hort');
    expect(frames).not.toContain('Beben');
    await act({ type: 'combat.next' }, (c) => current(c) === 'Ork');
    await act({ type: 'combat.next' }, (c) => current(c) === 'Ada');
    await act({ type: 'combat.next' }, (c) => current(c) === 'Hort');
    await fails(g, { type: 'combat.lairAction', option: 'beben' }, 'lairRepeat');
    const off = await act({ type: 'combat.lair', on: false }, (c) => c.combatants.length === 2);
    expect(current(off)).toBe('Ork');
  });
});

describe('Verstärkung', () => {
  const group = (fromRound?: number, entryId = 'srd-m-goblin') => ({
    entryId,
    count: 2,
    x: 300,
    y: 300,
    formation: 'line' as const,
    hidden: true,
    assetId: null,
    ...(fromRound ? { fromRound } : {}),
  });
  const encounter = async (g: Client, sceneId: string, groups: Encounter['groups']) => {
    const m = await g.act(
      { type: 'encounter.create', sceneId, name: 'Hinterhalt', groups },
      (x) => x.type === 'upsert' && x.kind === 'encounter',
    );
    return m.type === 'upsert' ? m.item.id : '';
  };
  const goblins = (c: Combat) => c.combatants.filter((x) => x.name.startsWith('Goblin'));

  it('trifft zu Rundenbeginn ein, auch wenn ein Spieler den Zug beendet', async () => {
    const { g, a, sceneId, act, fails } = await setup();
    const since = a.messages.length;
    const id = await encounter(g, sceneId, [group(2)]);
    const started = await act(
      { type: 'encounter.start', id },
      (c) => c.active && !!c.reinforcements,
    );
    expect(goblins(started)).toHaveLength(0);
    expect(started.reinforcements).toMatchObject([{ round: 2 }]);
    // Fremder Zug: Der Versuch eines Spielers ruft keine Verstärkung.
    await act({ type: 'combat.next' }, (c) => current(c) === 'Ork');
    await fails(a, { type: 'combat.next' }, 'forbidden');
    // Ada ans Ende der Runde: Der Spieler schaltet in Runde 2.
    const ada = started.combatants.find((c) => c.name === 'Ada')!;
    await act({ type: 'combat.update', id: ada.id, initiative: 1 }, (c) => names(c)[1] === 'Ada');
    await act({ type: 'combat.next' }, (c) => current(c) === 'Ada');
    const round2 = await act({ type: 'combat.next' }, (c) => c.round === 2, a);
    expect(goblins(round2)).toHaveLength(2);
    expect(goblins(round2).every((c) => c.initiative !== null)).toBe(true);
    expect(round2.reinforcements).toBeUndefined();
    // Neue handeln erst in der neuen Runde: Der Erste der Reihenfolge ist dran.
    expect(round2.currentId).toBe(round2.combatants[0]!.id);
    // Spieler erfahren weder Ankündigung noch Ankunft verdeckter Gegner.
    const frames = JSON.stringify(await a.settle(since));
    expect(frames).not.toContain('reinforcements');
    expect(frames).not.toContain('Verstärkung');
    expect(frames).not.toContain('Goblin');
  });

  it('lässt sich sofort holen oder absagen, nur durch die SL', async () => {
    const { g, a, sceneId, act, fails } = await setup();
    const id = await encounter(g, sceneId, [group(), group(3), group(5)]);
    const c = await act({ type: 'encounter.start', id }, (x) => x.reinforcements?.length === 2);
    expect(goblins(c)).toHaveLength(2);
    const [early, late] = c.reinforcements!;
    await fails(a, { type: 'encounter.reinforce', id: early!.id, action: 'now' }, 'forbidden');
    const now = await act(
      { type: 'encounter.reinforce', id: early!.id, action: 'now' },
      (x) => x.reinforcements?.length === 1,
    );
    expect(goblins(now)).toHaveLength(4);
    await act(
      { type: 'encounter.reinforce', id: late!.id, action: 'cancel' },
      (x) => !x.reinforcements,
    );
    await fails(g, { type: 'encounter.reinforce', id: late!.id, action: 'now' }, 'notFound');
  });

  it('hält den Zugwechsel nicht auf, wenn das Monster inzwischen fehlt', async () => {
    const { g, sceneId, act } = await setup();
    const own = await g.act(
      {
        type: 'compendium.create',
        entry: {
          kind: 'monster',
          name: 'Schatten',
          nameEn: '',
          meta: '',
          text: '',
          roll: '',
          level: null,
          uses: null,
          system: 'dnd5e',
          creature: null,
          assetId: null,
          monster: {
            type: 'Untoter',
            alignment: '',
            ac: 12,
            hp: 9,
            hitDice: '',
            speed: 9,
            speedNote: '',
            abilities: [10, 10, 10, 10, 10, 10],
            cr: '1',
            bonuses: {},
            senses: '',
            languages: '',
            traits: [],
            actions: [],
            portrait: 'monster',
          },
        },
      },
      (m) => m.type === 'upsert' && m.kind === 'compendium',
    );
    const entryId = own.type === 'upsert' ? own.item.id : '';
    const id = await encounter(g, sceneId, [group(2, entryId)]);
    await act({ type: 'encounter.start', id }, (c) => !!c.reinforcements);
    await g.act({ type: 'compendium.delete', id: entryId }, (m) => m.type === 'remove');
    await act({ type: 'combat.next' }, (c) => current(c) === 'Ork');
    const next = await act({ type: 'combat.next' }, (c) => c.round === 2);
    expect(next.reinforcements).toBeUndefined();
    expect(names(next)).toEqual(['Ada', 'Ork']);
  });

  it('braucht jemanden, der von Anfang an kämpft', async () => {
    const { g, sceneId, act, fails } = await setup();
    await act({ type: 'combat.end' });
    const id = await encounter(g, sceneId, [group(2)]);
    await fails(g, { type: 'encounter.start', id }, 'encounterNoStart');
  });
});
