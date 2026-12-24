import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ClientMessage, Combat, Message, ServerMessage, Token } from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

type Ask = Extract<ServerMessage, { type: 'dice.ask' }>;
const asks = (list: ServerMessage[]) => list.filter((m): m is Ask => m.type === 'dice.ask');
const errors = (list: ServerMessage[]) => list.flatMap((m) => (m.type === 'error' ? [m.code] : []));
const messages = (list: ServerMessage[]): Message[] =>
  list.flatMap((m) => (m.type === 'message' ? [m.item] : []));
const combats = (list: ServerMessage[]): Combat[] =>
  list.flatMap((m) => (m.type === 'combat' ? [m.state] : []));

/** Ada und Finn (beide Alex) neben einem Ork der SL mit RK 15; echte Würfel sind an. */
async function setup(ownDice = true) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(
    srv.base,
    adv.id,
    await joinPlayer(srv.base, adv.inviteToken, 'Alex'),
  );
  const b = await Client.connect(
    srv.base,
    adv.id,
    await joinPlayer(srv.base, adv.inviteToken, 'Bea'),
  );
  open.push(g, a, b);
  const run = async (c: Client, msg: ClientMessage) => {
    const since = [g, a, b].map((x) => x.messages.length);
    c.send(msg);
    await c.settle(0, 0);
    await g.settle(0, 0);
    const [gm_, alex, bea] = [g, a, b].map((x, i) => x.messages.slice(since[i]));
    return { gm: gm_!, alex: alex!, bea: bea! };
  };
  const item = <T>(list: ServerMessage[], kind: string) =>
    list
      .flatMap((m) => (m.type === 'upsert' && m.kind === kind ? [m.item as unknown as T] : []))
      .at(-1)!;
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  await run(g, { type: 'fog.update', sceneId: scene.id, enabled: false });
  const make = async (
    name: string,
    owner: string | null,
    col: number,
    values: Character['values'],
  ) => {
    const { gm: made } = await run(g, {
      type: 'character.create',
      name,
      templateId: 'dnd5e',
      ownerPlayerId: owner,
    });
    const { id } = item<Character>(made, 'character');
    await run(g, { type: 'character.update', id, values });
    const placed = await run(g, {
      type: 'token.create',
      sceneId: scene.id,
      name,
      assetId: null,
      color: '#aa3333',
      x: col * scene.gridSize,
      y: 2 * scene.gridSize,
      size: 1,
      hidden: false,
      ownerPlayerId: owner,
    });
    const token = item<Token>(placed.gm, 'token').id;
    await run(g, { type: 'token.update', id: token, characterId: id });
    return { id, token };
  };
  const alexId = a.state.me.playerId!;
  const ada = await make('Ada', alexId, 2, { hp: 20, hpMax: 20, ac: 12, dex: 14, wis: 10 });
  const finn = await make('Finn', alexId, 4, { hp: 20, hpMax: 20, ac: 12, dex: 10 });
  const orc = await make('Ork', null, 3, { hp: 15, hpMax: 15, ac: 15 });
  if (ownDice) await run(g, { type: 'rights.update', rights: { ownDice: true } });
  const sheet = (id: string) =>
    g.messages
      .flatMap((m) => (m.type === 'upsert' && m.kind === 'character' ? [m.item as Character] : []))
      .filter((c) => c.id === id)
      .at(-1)!;
  return { g, a, b, run, ada, finn, orc, alexId, sheet };
}

const d20 = (hand?: number[] | 'server'): ClientMessage => ({
  type: 'dice.roll',
  expression: 'd20+3',
  ...(hand ? { hand } : {}),
});

describe('Echte Würfel: Schalter', () => {
  it('aus (Vorgabe): Server würfelt, eingetragene Augen sind verboten', async () => {
    const t = await setup(false);
    const plain = await t.run(t.a, d20());
    expect(asks(plain.alex)).toEqual([]);
    expect(messages(plain.alex)[0]!.roll!.hand).toBeUndefined();
    const forged = await t.run(t.a, d20([20]));
    expect(errors(forged.alex)).toEqual(['rightDisabled']);
    expect(messages(forged.gm)).toEqual([]);
  });

  it('gilt je Spieler abweichend', async () => {
    const t = await setup(false);
    await t.run(t.g, { type: 'rights.player', id: t.alexId, rights: { ownDice: true } });
    expect(asks((await t.run(t.a, d20())).alex)).toHaveLength(1);
    expect(asks((await t.run(t.b, d20())).bea)).toEqual([]);
    expect(errors((await t.run(t.b, d20([20]))).bea)).toEqual(['rightDisabled']);
  });
});

describe('Echte Würfel: Wurf', () => {
  it('fragt nur den Werfenden, rechnet dann selbst und zeigt „von Hand“ allen', async () => {
    const t = await setup();
    const asked = await t.run(t.a, d20());
    expect(asks(asked.alex)[0]).toMatchObject({
      msg: { type: 'dice.roll', expression: 'd20+3' },
      parts: [{ part: 'roll', expression: 'd20+3' }],
    });
    expect([...asks(asked.gm), ...asks(asked.bea), ...messages(asked.gm)]).toEqual([]);
    const done = await t.run(t.a, d20([17]));
    expect(messages(done.bea)[0]!.roll).toMatchObject({ total: 20, hand: true });
    const server = await t.run(t.a, d20('server'));
    expect(messages(server.bea)[0]!.roll!.hand).toBeUndefined();
  });

  it('falsche Anzahl oder unmögliche Augen: abgelehnt, nichts im Protokoll', async () => {
    const t = await setup();
    for (const hand of [[21], [3, 4], []]) {
      const r = await t.run(t.a, { type: 'dice.roll', expression: 'd20+3', hand });
      expect(errors(r.alex), String(hand)).toEqual(['handDice']);
      expect(messages(r.gm)).toEqual([]);
    }
  });

  it('ohne „Frei würfeln“ helfen auch echte Würfel nicht', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'rights.update', rights: { dice: false } });
    expect(errors((await t.run(t.a, d20([20]))).alex)).toEqual(['rightDisabled']);
  });
});

describe('Echte Würfel: Angriff', () => {
  const attack = (as: string, target: string, hand?: number[]): ClientMessage => ({
    type: 'dice.roll',
    expression: 'd20+5',
    as,
    attack: { targetIds: [target], damage: '1d8+3' },
    ...(hand ? { hand } : {}),
  });

  it('fragt Wurf und Schaden zusammen; Danebenschlagen verrät vorher nichts', async () => {
    const t = await setup();
    const asked = asks((await t.run(t.a, attack(t.ada.id, t.orc.token))).alex)[0]!;
    expect(asked.parts).toEqual([
      { part: 'attack', expression: 'd20+5' },
      { part: 'damage', expression: '1d8+3' },
    ]);
    const only = await t.run(t.a, attack(t.ada.id, t.orc.token, [12]));
    expect(errors(only.alex)).toEqual(['handDice']);
    const hit = messages((await t.run(t.a, attack(t.ada.id, t.orc.token, [12, 7]))).gm)[0]!;
    expect(hit.roll).toMatchObject({ total: 17, hand: true });
    expect(hit.attack).toMatchObject({ targets: [{ outcome: 'hit' }], damage: { total: 10 } });
    const miss = messages((await t.run(t.a, attack(t.ada.id, t.orc.token, [2, 7]))).gm)[0]!;
    expect(miss.attack).toMatchObject({ targets: [{ outcome: 'miss' }], damage: null });
  });

  it('natürliche 20 braucht die doppelten Schadenswürfel', async () => {
    const t = await setup();
    expect(errors((await t.run(t.a, attack(t.ada.id, t.orc.token, [20, 7]))).alex)).toEqual([
      'handDice',
    ]);
    const crit = messages((await t.run(t.a, attack(t.ada.id, t.orc.token, [20, 7, 5]))).gm)[0]!;
    expect(crit.attack).toMatchObject({ crit: true, damage: { total: 15 } });
  });

  it('kritisch aus nächster Nähe: die zusätzlichen Würfel wirft der Server', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'character.update', id: t.orc.id, conditions: ['paralyzed'] });
    const asked = asks((await t.run(t.a, attack(t.ada.id, t.orc.token))).alex)[0]!;
    expect(asked.parts[0]!.expression).toContain('2d20kh1');
    const m = messages((await t.run(t.a, attack(t.ada.id, t.orc.token, [12, 4, 8]))).gm)[0]!;
    expect(m.attack!.damage!.expression).toBe('2d8+3');
    const [dice] = m.attack!.damage!.terms;
    expect(dice).toMatchObject({ rolls: [{ value: 8 }, { value: expect.any(Number) }] });
  });
});

describe('Echte Würfel: verlangte Würfe', () => {
  it('Initiative: jede eigene Figur fragt für sich', async () => {
    const t = await setup();
    const added = await t.run(t.g, {
      type: 'combat.add',
      entries: [t.ada, t.finn].map((x, i) => ({
        tokenId: x.token,
        characterId: x.id,
        name: ['Ada', 'Finn'][i]!,
        hidden: false,
      })),
    });
    const ids = combats(added.gm)
      .at(-1)!
      .combatants.map((c) => c.id);
    const asked = asks((await t.run(t.a, { type: 'combat.roll', ids })).alex);
    expect(asked.map((x) => x.name)).toEqual(['Ada', 'Finn']);
    expect(errors((await t.run(t.a, { type: 'combat.roll', ids, hand: [3] })).alex)).toEqual([
      'handDice',
    ]);
    // „Server würfelt“ mit fremder Figur: alles oder nichts, wie ohne echte Würfel.
    const orc = await t.run(t.g, {
      type: 'combat.add',
      entries: [{ tokenId: t.orc.token, characterId: t.orc.id, name: 'Ork', hidden: false }],
    });
    const all = combats(orc.gm)
      .at(-1)!
      .combatants.map((c) => c.id);
    const mixed = await t.run(t.a, { type: 'combat.roll', ids: all, hand: 'server' });
    expect([errors(mixed.alex), messages(mixed.gm)]).toEqual([['forbidden'], []]);
    const first = asked[0]!.msg;
    const rolled = await t.run(t.a, { ...first, hand: [15] });
    const total = combats(rolled.gm)
      .at(-1)!
      .combatants.find((c) => c.name === 'Ada')!.initiative;
    expect(total).toBe(messages(rolled.gm)[0]!.roll!.total);
    expect(messages(rolled.gm)[0]!.roll!.hand).toBe(true);
  });

  it('Probe: Augen gegen den SG; verdeckte Proben würfelt immer der Server', async () => {
    const t = await setup();
    const request = async (blind: boolean) =>
      messages(
        (
          await t.run(t.g, {
            type: 'check.request',
            field: 'wis',
            characterIds: [t.ada.id],
            dc: 12,
            blind,
          })
        ).gm,
      )[0]!.id;
    const roll = (messageId: string, hand?: number[]): ClientMessage => ({
      type: 'check.roll',
      messageId,
      characterIds: [t.ada.id],
      ...(hand ? { hand } : {}),
    });
    const id = await request(false);
    expect(asks((await t.run(t.a, roll(id))).alex)[0]).toMatchObject({ name: 'Ada' });
    const done = messages((await t.run(t.a, roll(id, [12]))).gm).at(-1)!;
    expect(done.check!.targets[0]).toMatchObject({ outcome: 'success', roll: { hand: true } });
    // Zweiter Versuch mit besseren Augen: schon gewürfelt.
    expect(messages((await t.run(t.a, roll(id, [20]))).gm)).toEqual([]);

    const secret = await request(true);
    const blind = await t.run(t.a, roll(secret));
    expect(asks(blind.alex)).toEqual([]);
    const forged = await t.run(t.a, roll(await request(true), [20]));
    expect(messages(forged.gm).at(-1)!.check!.targets[0]!.roll!.hand).toBeUndefined();
  });

  it('Rettungswurf gegen einen Zauber und Schaden eines eigenen Zaubers', async () => {
    const t = await setup();
    const cast = (as: string, targetIds: string[]): ClientMessage => ({
      type: 'spell.cast',
      label: 'Feuerball',
      as,
      damage: '2d6',
      targetIds,
      ability: 'dex',
      dc: 13,
      half: true,
    });
    const own = asks((await t.run(t.a, cast(t.ada.id, [t.orc.token]))).alex)[0]!;
    expect(own.parts).toEqual([{ part: 'roll', expression: '2d6' }]);
    const sent = await t.run(t.a, { ...own.msg, hand: [6, 5] });
    expect(messages(sent.gm)[0]!.roll).toMatchObject({ total: 11, hand: true });

    const foe = messages((await t.run(t.g, cast(t.orc.id, [t.ada.token, t.finn.token]))).gm)[0]!;
    const saves = asks(
      (
        await t.run(t.a, {
          type: 'save.roll',
          messageId: foe.id,
          tokenIds: [t.ada.token, t.finn.token],
        })
      ).alex,
    );
    expect(saves.map((x) => x.name)).toEqual(['Ada', 'Finn']);
    const saved = await t.run(t.a, { ...saves[0]!.msg, hand: [11] });
    const targets = messages(saved.gm).at(-1)!.save!.targets;
    expect(targets.find((x) => x.name === 'Ada')).toMatchObject({
      outcome: 'success',
      roll: { total: 13, hand: true },
    });
    expect(targets.find((x) => x.name === 'Finn')!.outcome).toBe('pending');
  });

  it('Todesrettung: natürliche 20 vom Tisch bringt die Figur zurück', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'token.hpDelta', ids: [t.ada.token], delta: -20 });
    const save: ClientMessage = { type: 'death.save', as: t.ada.id };
    expect(asks((await t.run(t.a, save)).alex)[0]).toMatchObject({ name: 'Ada' });
    expect(t.sheet(t.ada.id).values['hp']).toBe(0);
    await t.run(t.a, { ...save, hand: [20] });
    expect(t.sheet(t.ada.id).values['hp']).toBe(1);
  });

  it('für fremde Figuren fragt niemand', async () => {
    const t = await setup();
    const r = await t.run(t.b, { type: 'death.save', as: t.ada.id });
    expect([asks(r.bea), errors(r.bea)]).toEqual([[], ['forbidden']]);
  });
});

describe('Echte Würfel: Kosten', () => {
  it('die Nachfrage verbraucht nichts, erst der eingetragene Wurf', async () => {
    const t = await setup();
    const items = [
      {
        kind: 'item' as const,
        name: 'Heiltrank',
        qty: 2,
        note: '',
        roll: '2d4+2',
        uses: null,
        usesMax: null,
      },
    ];
    await t.run(t.g, { type: 'character.update', id: t.ada.id, items });
    const drink: ClientMessage = {
      type: 'dice.roll',
      expression: '2d4+2',
      label: 'Heiltrank',
      as: t.ada.id,
      use: { item: 'Heiltrank' },
    };
    const asked = asks((await t.run(t.a, drink)).alex)[0]!;
    expect(t.sheet(t.ada.id).items[0]!.qty).toBe(2);
    await t.run(t.a, { ...asked.msg, hand: [4, 1] });
    expect(t.sheet(t.ada.id).items[0]!.qty).toBe(1);
    // Ohne Vorrat fragt niemand erst nach den Augen.
    await t.run(t.a, { ...asked.msg, hand: [4, 1] });
    const empty = await t.run(t.a, drink);
    expect(asks(empty.alex)).toEqual([]);
    expect(errors(empty.alex)).toHaveLength(1);
  });
});

describe('Echte Würfel: Spielleitung', () => {
  it('fragt nur auf Wunsch, unabhängig vom Recht der Spieler', async () => {
    const t = await setup(false);
    expect(asks((await t.run(t.g, d20())).gm)).toEqual([]);
    const asked = await t.run(t.g, { type: 'dice.roll', expression: 'd20+3', hand: 'ask' });
    expect(asks(asked.gm)[0]!.msg).toEqual({ type: 'dice.roll', expression: 'd20+3' });
    expect([...asks(asked.alex), ...messages(asked.gm)]).toEqual([]);
    const done = await t.run(t.g, d20([17]));
    expect(messages(done.alex)[0]!.roll).toMatchObject({ total: 20, hand: true });
    expect(errors((await t.run(t.g, d20([21]))).gm)).toEqual(['handDice']);
  });

  it('„ask“ eines Spielers ohne Recht ändert nichts', async () => {
    const t = await setup(false);
    const r = await t.run(t.a, { type: 'dice.roll', expression: 'd20+3', hand: 'ask' });
    expect(asks(r.alex)).toEqual([]);
    expect(messages(r.gm)[0]!.roll!.hand).toBeUndefined();
  });

  it('mehr als acht Figuren auf einmal würfelt der Server', async () => {
    const t = await setup(false);
    const add = (n: number) =>
      t.run(t.g, {
        type: 'combat.add',
        entries: Array.from({ length: n }, (_, i) => ({
          tokenId: null,
          characterId: null,
          name: `Wache ${String.fromCharCode(65 + i)}`,
          hidden: true,
        })),
      });
    const few = combats((await add(8)).gm)
      .at(-1)!
      .combatants.map((c) => c.id);
    const one = await t.run(t.g, { type: 'combat.roll', ids: few, hand: 'ask' });
    expect(asks(one.gm)).toHaveLength(8);
    const all = combats((await add(1)).gm)
      .at(-1)!
      .combatants.map((c) => c.id);
    const many = await t.run(t.g, { type: 'combat.roll', ids: all, hand: 'ask' });
    expect(asks(many.gm)).toEqual([]);
    expect(
      combats(many.gm)
        .at(-1)!
        .combatants.every((c) => c.initiative !== null),
    ).toBe(true);
  });
});

describe('Echte Würfel: Verstecken und Packen', () => {
  async function fight() {
    const t = await setup();
    const added = await t.run(t.g, {
      type: 'combat.add',
      entries: [{ tokenId: t.ada.token, characterId: t.ada.id, name: 'Ada', hidden: false }],
    });
    const { id } = combats(added.gm).at(-1)!.combatants[0]!;
    await t.run(t.g, { type: 'combat.update', id, initiative: 10 });
    await t.run(t.g, { type: 'combat.start' });
    return t;
  }

  it('Verstecken fragt, bevor die Aktion verbraucht ist', async () => {
    const t = await fight();
    const hide: ClientMessage = { type: 'combat.standard', action: 'hide' };
    const asked = await t.run(t.a, hide);
    expect(asks(asked.alex)[0]).toMatchObject({ name: 'Ada', parts: [{ part: 'roll' }] });
    expect([messages(asked.gm), combats(asked.gm)]).toEqual([[], []]);
    const done = await t.run(t.a, { ...hide, hand: [14] });
    expect(messages(done.gm).find((m) => m.roll)!.roll).toMatchObject({ total: 16, hand: true });
    expect(combats(done.gm).at(-1)!.combatants[0]!.action).toBe('hide');
  });

  it('Durchatmen fragt, bevor die Bonusaktion verbraucht ist', async () => {
    const t = await fight();
    const values = { class: 'Kämpfer 3', hp: 5, hpMax: 30 };
    await t.run(t.g, { type: 'character.update', id: t.ada.id, values });
    const wind: ClientMessage = { type: 'feature.use', as: t.ada.id, feature: 'secondWind' };
    const asked = await t.run(t.a, wind);
    expect(asks(asked.alex)[0]).toMatchObject({ name: 'Ada', parts: [{ expression: '1d10+3' }] });
    expect([messages(asked.gm), combats(asked.gm)]).toEqual([[], []]);
    const done = await t.run(t.a, { ...wind, hand: [6] });
    expect(messages(done.gm).find((m) => m.roll)!.roll).toMatchObject({ total: 9, hand: true });
    expect(combats(done.gm).at(-1)!.combatants[0]!.bonus).toBeTruthy();
  });

  it('andere Standardaktionen fragen nicht', async () => {
    const t = await fight();
    const r = await t.run(t.a, { type: 'combat.standard', action: 'dodge' });
    expect(asks(r.alex)).toEqual([]);
    expect(combats(r.gm).at(-1)!.combatants[0]!.dodge).toBe(true);
  });

  it('Packen: eigene Probe von Hand, die Gegenprobe würfelt der Server', async () => {
    const t = await fight();
    const grab: ClientMessage = {
      type: 'combat.maneuver',
      maneuver: 'grapple',
      targetId: t.orc.token,
    };
    const asked = await t.run(t.a, grab);
    expect(asks(asked.alex)[0]!.parts).toHaveLength(1);
    expect([messages(asked.gm), combats(asked.gm)]).toEqual([[], []]);
    const rolls = messages((await t.run(t.a, { ...grab, hand: [18] })).gm).filter((m) => m.roll);
    expect(rolls.map((m) => m.roll!.hand)).toEqual([true, undefined]);
    expect(rolls[0]!.roll!.terms[0]).toMatchObject({ rolls: [{ value: 18 }] });
  });
});
