import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Character, ClientMessage, Message, ServerMessage, Token } from '@vtt/shared';
import { getOne, toCharacter, toToken } from '../src/repo';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

/** Nächste Würfel des Servers; leer = Zufall. */
const dice = vi.hoisted(() => [] as number[]);
vi.mock('node:crypto', async (load) => {
  const real = await load<typeof import('node:crypto')>();
  const randomInt = (min: number, max: number) => dice.shift() ?? real.randomInt(min, max);
  return { ...real, randomInt };
});

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  dice.length = 0;
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const messages = (list: ServerMessage[]): Message[] =>
  list.flatMap((m) => (m.type === 'message' ? [m.item] : []));
const errors = (list: ServerMessage[]) => list.flatMap((m) => (m.type === 'error' ? [m.code] : []));
const keys = (list: ServerMessage[]) => messages(list).map((m) => m.i18n?.key);
/** Letzter Stand des letzten Angriffs. */
const last = (list: ServerMessage[]) =>
  messages(list)
    .filter((m) => m.attack)
    .at(-1)!;

const POWER = {
  kind: 'ability' as const,
  name: 'Schwarze Flamme',
  qty: 1,
  note: '',
  roll: '1d8',
  uses: null,
  usesMax: null,
  level: 1,
};

/** Grim (Alex) neben einem Ghul der SL; Bea sieht zu. */
async function setup(hero: Character['values'] = {}, foe: Character['values'] = {}) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const g = await Client.connect(srv.base, adv.id, gm);
  const join = async (name: string) =>
    Client.connect(srv.base, adv.id, await joinPlayer(srv.base, adv.inviteToken, name));
  const a = await join('Alex');
  const b = await join('Bea');
  open.push(g, a, b);
  const run = async (c: Client, msg: ClientMessage) => {
    const since = [g, a, b].map((x) => x.messages.length);
    c.send(msg);
    await c.settle(0, 0);
    const [gm_, alex, bea] = [g, a, b].map((x, i) => x.messages.slice(since[i]));
    return { gm: gm_!, alex: alex!, bea: bea! };
  };
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  await run(g, { type: 'fog.update', sceneId: scene.id, enabled: false });
  const make = async (
    name: string,
    ownerPlayerId: string | null,
    col: number,
    values: Character['values'],
    extra: { items?: Character['items']; quickRolls?: Character['quickRolls'] },
  ) => {
    const made = await run(g, {
      type: 'character.create',
      name,
      templateId: 'morkborg',
      ownerPlayerId,
    });
    const { id } = made.gm.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'character' ? [m.item as Character] : [],
    )[0]!;
    await run(g, { type: 'character.update', id, values, ...extra });
    const placed = await run(g, {
      type: 'token.create',
      sceneId: scene.id,
      name,
      assetId: null,
      color: '#aa3333',
      x: (col + 60.5) * scene.gridSize,
      y: 62.5 * scene.gridSize,
      size: 1,
      hidden: false,
      ownerPlayerId,
    });
    const token = placed.gm.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'token' ? [m.item as Token] : [],
    )[0]!.id;
    await run(g, { type: 'token.update', id: token, characterId: id });
    return { id, token };
  };
  const grim = await make(
    'Grim',
    a.state.me.playerId!,
    2,
    { hp: 6, hpMax: 6, weapon: 'Flegel W8', strength: 1, agility: 0, omens: 2, ...hero },
    { items: [POWER] },
  );
  const ghoul = await make(
    'Ghul',
    null,
    3,
    { hp: 9, hpMax: 9, morale: 7, armorTier: 1, ...foe },
    { quickRolls: [{ label: 'Biss ⚔', expression: '1d6' }] },
  );
  const sheet = (id: string) => getOne(srv.db, 'characters', toCharacter, id, adv.id)!;
  const token = (id: string) => getOne(srv.db, 'tokens', toToken, id, adv.id)!;
  const hit = (id: string, delta: number, source?: string) =>
    run(g, { type: 'token.hpDelta', ids: [id], delta, ...(source ? { source } : {}) });
  const swing = () =>
    run(a, { type: 'mb.attack', as: grim.id, label: 'Flegel', targetId: ghoul.token });
  const bite = () =>
    run(g, { type: 'mb.attack', as: ghoul.id, label: 'Biss', targetId: grim.token });
  const omen = (messageId: string, use: 'max' | 'reroll' | 'less' | 'calm' | 'ease') =>
    run(a, { type: 'mb.omen', messageId, characterId: grim.id, use });
  return { g, a, b, adv, run, make, grim, ghoul, sheet, token, hit, swing, bite, omen };
}

describe('Mörk Borg: Angriff der Spieler', () => {
  it('trifft gegen DR 12; Rüstung zieht einen Würfel ab und bleibt SL-Wissen', async () => {
    const t = await setup();
    dice.push(11, 5, 2);
    const r = await t.swing();
    const gm = last(r.gm);
    expect(gm.roll).toMatchObject({ total: 12 });
    expect(gm.attack).toMatchObject({
      targets: [{ outcome: 'hit', armor: 2 }],
      damage: { total: 5 },
      mb: { side: 'attack', dr: 12, armor: { die: 2, value: 2 } },
    });
    for (const seen of [last(r.alex), last(r.bea)]) {
      expect(seen.attack!.targets[0]).not.toHaveProperty('armor');
      expect(seen.attack!.mb).toEqual({
        side: 'attack',
        dr: 12,
        attacker: t.grim.id,
        gmDefender: true,
      });
    }
  });

  it('Krit verdoppelt, Aufheben nimmt es zurück', async () => {
    const t = await setup();
    dice.push(20, 5, 1);
    const m = last((await t.swing()).gm);
    expect(m.attack).toMatchObject({ crit: true, damage: { total: 10 }, mb: { worn: true } });
    expect(t.sheet(t.ghoul.id).values['armorTier']).toBe(1);
    const calm = last((await t.omen(m.id, 'calm')).gm);
    expect(calm.attack).toMatchObject({
      crit: false,
      damage: { total: 5 },
      targets: [{ outcome: 'hit', armor: 1 }],
    });
    expect(calm.attack!.mb).not.toHaveProperty('worn');
    expect(t.sheet(t.grim.id).values['omens']).toBe(1);
  });

  it('Rüstung leidet erst mit dem Schaden der SL; Zurücknehmen heilt beides', async () => {
    const t = await setup();
    dice.push(20, 2, 1);
    const m = last((await t.swing()).gm);
    const hit = await t.hit(t.ghoul.token, -3, m.id);
    expect(t.sheet(t.ghoul.id).values).toMatchObject({ armorTier: 0, hp: 6 });
    // Der Spieler sieht die Quelle des Schadens nicht, wohl aber, dass es zu spät ist.
    expect(last(hit.alex).attack!.mb).toMatchObject({ applied: true });
    await t.hit(t.ghoul.token, -1, m.id);
    expect(t.sheet(t.ghoul.id).values['armorTier']).toBe(0);
    const undo = async (list: ServerMessage[]) =>
      t.run(t.g, { type: 'hp.undo', messageId: messages(list).find((x) => x.hp)!.id });
    await undo(hit.gm);
    expect(t.sheet(t.ghoul.id).values).toMatchObject({ armorTier: 1, hp: 8 });
  });

  it('Omen: DR senken macht aus knapp daneben einen Treffer, dann höchster Schaden', async () => {
    const t = await setup();
    dice.push(8);
    const m = last((await t.swing()).gm);
    expect(m.attack!.targets[0]!.outcome).toBe('miss');
    dice.push(2, 1);
    expect(last((await t.omen(m.id, 'ease')).gm).attack).toMatchObject({ damage: { total: 2 } });
    expect(last((await t.omen(m.id, 'max')).gm).attack).toMatchObject({ damage: { total: 8 } });
    expect(errors((await t.omen(m.id, 'reroll')).alex)).toEqual(['luckNone']);
  });

  it('Omen nur am letzten Angriff, nur eigene und nur vor dem Schaden', async () => {
    const t = await setup();
    dice.push(15, 3, 1);
    const first = last((await t.swing()).gm);
    dice.push(15, 3, 1);
    const second = last((await t.swing()).gm);
    expect(errors((await t.omen(first.id, 'max')).alex)).toEqual(['mbOmenGone']);
    const foreign = await t.run(t.b, {
      type: 'mb.omen',
      messageId: second.id,
      characterId: t.grim.id,
      use: 'max',
    });
    expect(errors(foreign.bea)).toEqual(['forbidden']);
    await t.hit(t.ghoul.token, -2, second.id);
    expect(errors((await t.omen(second.id, 'max')).alex)).toEqual(['rerollDamage']);
    expect(t.sheet(t.grim.id).values['omens']).toBe(2);
  });

  it('eigene DR des Gegners zählt; fremde Bögen und zu weit entfernte Ziele nicht', async () => {
    const t = await setup({}, { attackDr: 14 });
    dice.push(12);
    expect(last((await t.swing()).gm).attack).toMatchObject({
      targets: [{ outcome: 'miss' }],
      mb: { dr: 14 },
    });
    const foreign = await t.run(t.b, {
      type: 'mb.attack',
      as: t.grim.id,
      label: 'Flegel',
      targetId: t.ghoul.token,
    });
    expect(messages(foreign.gm)).toEqual([]);
    expect(errors(foreign.bea)).toHaveLength(1);
    const far = t.token(t.ghoul.token);
    await t.run(t.g, { type: 'token.move', id: far.id, x: far.x + 400, y: far.y });
    expect(errors((await t.swing()).alex)).toEqual(['outOfReach']);
  });

  it('verdecktes Ziel verrät weder DR noch Bögen', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'token.update', id: t.ghoul.token, hidden: true });
    expect(errors((await t.swing()).alex)).toEqual(['notFound']);
    const r = await t.run(t.g, {
      type: 'mb.attack',
      as: t.grim.id,
      label: 'Flegel',
      targetId: t.ghoul.token,
    });
    expect(last(r.bea).attack).toMatchObject({ targets: [], damage: null });
    expect(last(r.bea).attack).not.toHaveProperty('mb');
  });
});

describe('Mörk Borg: echte Würfel', () => {
  it('Angriff fragt Wurf und Schaden, Abwehr nur den eigenen W20', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'rights.update', rights: { ownDice: true } });
    const ask = (list: ServerMessage[]) => list.flatMap((m) => (m.type === 'dice.ask' ? [m] : []));
    const attack = ask((await t.swing()).alex)[0]!;
    expect(attack.parts.map((p) => p.part)).toEqual(['roll', 'damage']);
    // Nur die Rüstung des Ghuls würfelt der Server.
    dice.push(2);
    const hit = last((await t.run(t.a, { ...attack.msg, hand: [11, 5] })).gm);
    expect(hit.roll).toMatchObject({ total: 12, hand: true });
    expect(hit.attack!.targets).toMatchObject([{ outcome: 'hit', armor: 2 }]);
    expect(hit.attack!.damage!.terms[0]).toMatchObject({ rolls: [{ value: 5 }] });

    const announced = last((await t.bite()).gm);
    const defend = await t.run(t.a, { type: 'mb.defend', messageId: announced.id });
    expect(ask(defend.alex)[0]!.parts).toHaveLength(1);
    const done = last((await t.run(t.a, { ...ask(defend.alex)[0]!.msg, hand: [20] })).gm);
    expect(done).toMatchObject({
      roll: { hand: true },
      attack: { targets: [{ outcome: 'miss' }] },
    });
  });
});

describe('Mörk Borg: Abwehr', () => {
  it('SL sagt an, der Spieler wehrt ab; Patzer verdoppelt', async () => {
    const t = await setup({ armorTier: 2 });
    const declared = await t.bite();
    const ask = last(declared.alex);
    expect(ask).toMatchObject({
      roll: null,
      attack: { mb: { open: true, side: 'defense', dr: 14 } },
    });
    expect(ask.attack!.mb).not.toHaveProperty('source');
    expect(ask.attack!.mb).not.toHaveProperty('attacker');
    expect(errors((await t.run(t.b, { type: 'mb.defend', messageId: ask.id })).bea)).toEqual([
      'forbidden',
    ]);
    dice.push(1, 4, 3);
    const m = last((await t.run(t.a, { type: 'mb.defend', messageId: ask.id })).alex);
    // Die eigene Rüstung sieht der Spieler.
    expect(m).toMatchObject({
      characterName: 'Grim',
      attack: {
        damage: { total: 8 },
        targets: [{ outcome: 'crit', armor: 3 }],
        mb: { fumble: true, worn: true, armor: { die: 4, value: 3 } },
      },
    });
    expect(errors((await t.run(t.a, { type: 'mb.defend', messageId: ask.id })).alex)).toEqual([
      'reactionExpired',
    ]);
  });

  it('Schild: 1 Schaden weniger oder geopfert; Omen mindert um 1W6', async () => {
    const t = await setup({ shield: true });
    const ask = last((await t.bite()).alex);
    dice.push(5, 6);
    const m = last((await t.run(t.a, { type: 'mb.defend', messageId: ask.id })).alex);
    expect(m.attack).toMatchObject({ damage: { total: 6 }, targets: [{ armor: 1 }] });
    dice.push(3);
    expect(last((await t.omen(m.id, 'less')).alex).attack!.targets[0]!.armor).toBe(4);
    const broke = last((await t.run(t.a, { type: 'mb.shield', messageId: m.id })).alex);
    expect(broke.attack).toMatchObject({ damage: null, mb: { sacrificed: true } });
    expect(t.sheet(t.grim.id).values['shield']).toBe(false);
  });

  it('von selbst gebucht: Schild und Omen wirken noch, die Buchung zieht nach', async () => {
    const t = await setup({ hp: 9, hpMax: 9, shield: true });
    await t.run(t.g, { type: 'autoHp.set', mode: 'all' });
    const hitBy = async () => {
      const ask = last((await t.bite()).alex);
      dice.push(5, 6);
      return last((await t.run(t.a, { type: 'mb.defend', messageId: ask.id })).alex);
    };
    const first = await hitBy();
    expect(t.sheet(t.grim.id).values['hp']).toBe(4);
    dice.push(3);
    expect(errors((await t.omen(first.id, 'less')).alex)).toEqual([]);
    expect(t.sheet(t.grim.id).values).toMatchObject({ hp: 7, omens: 1 });
    const second = await hitBy();
    expect(t.sheet(t.grim.id).values['hp']).toBe(2);
    // Der ältere Treffer steht fest, der letzte geht noch in den Schild.
    const late = await t.run(t.a, { type: 'mb.shield', messageId: first.id });
    expect(errors(late.alex)).toEqual(['reactionExpired']);
    expect(errors((await t.run(t.a, { type: 'mb.shield', messageId: second.id })).alex)).toEqual(
      [],
    );
    expect(t.sheet(t.grim.id).values).toMatchObject({ hp: 7, shield: false });
  });

  it('geopferter Schild mindert auch andere offene Treffer nicht mehr', async () => {
    const t = await setup({ shield: true });
    const hitBy = async () => {
      const ask = last((await t.bite()).alex);
      dice.push(5, 6);
      return last((await t.run(t.a, { type: 'mb.defend', messageId: ask.id })).alex);
    };
    const first = await hitBy();
    const second = await hitBy();
    const r = await t.run(t.a, { type: 'mb.shield', messageId: second.id });
    const other = messages(r.alex).find((x) => x.id === first.id)!;
    expect(other.attack!.mb).not.toHaveProperty('shield');
    expect(other.attack!.targets[0]).not.toHaveProperty('armor');
  });

  it('Wehrlose werden ohne Abwehr getroffen', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'character.update', id: t.grim.id, conditions: ['unconscious'] });
    dice.push(20, 4);
    expect(last((await t.bite()).alex).attack).toMatchObject({
      crit: false,
      damage: { total: 4 },
      mb: { helpless: true },
    });
  });
});

describe('Mörk Borg: zerbrochen', () => {
  it('genau 0 TP: liegt Runden am Boden und steht mit 1W4 TP auf', async () => {
    const t = await setup();
    dice.push(1, 2);
    expect(keys((await t.hit(t.grim.token, -6)).alex)).toContain('mbBrokenOut');
    expect(t.token(t.grim.token).conditions).toEqual(['unconscious']);
    await t.run(t.a, { type: 'death.save', as: t.grim.id });
    expect(t.sheet(t.grim.id).values['brokenRounds']).toBe(1);
    dice.push(3);
    expect(keys((await t.run(t.a, { type: 'death.save', as: t.grim.id })).alex)).toContain(
      'mbRises',
    );
    expect(t.token(t.grim.token)).toMatchObject({ hp: 3, conditions: [] });
  });

  it('unter 0 TP: tot; Zurücknehmen holt zurück', async () => {
    const t = await setup();
    const r = await t.hit(t.grim.token, -7);
    expect(t.sheet(t.grim.id).conditions).toEqual(['dead']);
    const entry = messages(r.gm).find((m) => m.hp)!;
    await t.run(t.g, { type: 'hp.undo', messageId: entry.id });
    expect(t.sheet(t.grim.id)).toMatchObject({ conditions: [], values: { hp: 6 } });
  });

  it('im Liegen getroffen: tot, mit Eintrag zum Zurücknehmen', async () => {
    const t = await setup();
    dice.push(1, 3);
    await t.hit(t.grim.token, -6);
    const r = await t.hit(t.grim.token, -2);
    expect(t.sheet(t.grim.id).conditions).toContain('dead');
    const entry = messages(r.gm).find((m) => m.hp)!;
    await t.run(t.g, { type: 'hp.undo', messageId: entry.id });
    expect(t.sheet(t.grim.id).conditions).not.toContain('dead');
  });

  it('Verbluten: Heilung stoppt es, sonst tötet die Spielzeit', async () => {
    const t = await setup();
    dice.push(3, 1);
    await t.hit(t.grim.token, -6);
    expect(t.sheet(t.grim.id).conditions).toEqual(['dying']);
    await t.hit(t.grim.token, 2);
    expect(t.sheet(t.grim.id).conditions).toEqual([]);
    dice.push(3, 1);
    await t.hit(t.grim.token, -2);
    await t.run(t.g, { type: 'time.advance', seconds: 1800 });
    expect(t.sheet(t.grim.id).conditions).toEqual(['dying']);
    await t.run(t.g, { type: 'time.advance', seconds: 1800 });
    expect(t.sheet(t.grim.id).conditions).toEqual(['dead']);
  });
});

describe('Mörk Borg: Kräfte und Rast', () => {
  const cast = (t: Awaited<ReturnType<typeof setup>>) =>
    t.run(t.a, { type: 'spell.check', as: t.grim.id, item: POWER.name });
  const checkOf = (list: ServerMessage[]) =>
    messages(list)
      .filter((m) => m.check)
      .at(-1)!;

  it('gelungen wirkt sofort und verbraucht eine Kraft; danach ist Schluss', async () => {
    const t = await setup({ powersLeft: 1 });
    dice.push(12, 5);
    const [check, effect] = messages((await cast(t)).bea);
    expect(check!.check).toMatchObject({ dc: 12, power: { name: POWER.name } });
    expect(effect!.roll).toMatchObject({ total: 5 });
    expect(t.sheet(t.grim.id).values['powersLeft']).toBe(0);
    expect(errors((await cast(t)).alex)).toEqual(['mbPowerSpent']);
  });

  it('misslungen kostet TP und macht benommen; ein Omen nimmt es zurück', async () => {
    const t = await setup({ powersLeft: 2 });
    dice.push(5, 2);
    const m = checkOf((await cast(t)).alex);
    expect(m.check).toMatchObject({ targets: [{ outcome: 'fail' }], power: { loss: 2 } });
    expect(t.sheet(t.grim.id).values).toMatchObject({ hp: 4, dizzy: true });
    expect(t.token(t.grim.token).hp).toBe(4);
    dice.push(19, 6);
    const again = await t.run(t.a, {
      type: 'luck.spend',
      messageId: m.id,
      characterId: t.grim.id,
    });
    expect(checkOf(again.alex).check).toMatchObject({ targets: [{ outcome: 'success' }] });
    expect(t.sheet(t.grim.id).values).toMatchObject({ hp: 6, dizzy: false, omens: 1 });
  });

  it('Omen auf eine alte Kraft: nicht über das Maximum, nach einem Angriff zu spät', async () => {
    const t = await setup({ powersLeft: 3 });
    const spend = (messageId: string) =>
      t.run(t.a, { type: 'luck.spend', messageId, characterId: t.grim.id });
    dice.push(5, 2);
    const m = checkOf((await cast(t)).alex);
    await t.run(t.g, { type: 'character.update', id: t.grim.id, values: { hp: 6 } });
    dice.push(19, 6);
    await spend(m.id);
    expect(t.sheet(t.grim.id).values).toMatchObject({ hp: 6, dizzy: false });
    dice.push(5, 1);
    const later = checkOf((await cast(t)).alex);
    await t.swing();
    expect(errors((await spend(later.id)).alex)).toHaveLength(1);
  });

  it('ohne eingetragene TP kostet ein Fehlschlag nichts', async () => {
    const t = await setup({ powersLeft: 1, hp: '' });
    dice.push(5, 2);
    await cast(t);
    expect(t.sheet(t.grim.id)).toMatchObject({ conditions: [], values: { hp: '', dizzy: true } });
  });

  it('benommen misslungen: Katastrophe; nach einer Stunde ist der Kopf wieder klar', async () => {
    const t = await setup({ powersLeft: 3 });
    dice.push(5, 1);
    await cast(t);
    dice.push(5, 1, 7);
    expect(checkOf((await cast(t)).alex).check!.power).toMatchObject({ loss: 1, catastrophe: 7 });
    await t.run(t.g, { type: 'time.advance', seconds: 3600 });
    expect(t.sheet(t.grim.id).values['dizzy']).toBe(false);
  });

  it('schwere Rüstung sperrt Kräfte', async () => {
    const t = await setup({ powersLeft: 1, armorTier: 2 });
    expect(errors((await cast(t)).alex)).toEqual(['mbPowerArmor']);
  });

  it('Nachtruhe heilt und würfelt Kräfte und Omen', async () => {
    const t = await setup({ hp: 1, omens: 0, presence: 1 });
    dice.push(3, 2, 2);
    const r = await t.run(t.a, { type: 'character.rest', id: t.grim.id, kind: 'long' });
    expect(keys(r.alex)).toContain('mbRestLong');
    expect(t.sheet(t.grim.id).values).toMatchObject({ hp: 4, powersLeft: 3, omens: 2 });
    expect(t.token(t.grim.token).hp).toBe(4);
  });
});

describe('Mörk Borg: Moral', () => {
  it('einzelner Gegner auf einem Drittel würfelt, nur die SL liest mit', async () => {
    const t = await setup();
    dice.push(6, 5, 2);
    const r = await t.hit(t.ghoul.token, -6);
    expect(keys(r.gm)).toContain('mbMoraleFlees');
    expect(keys(r.alex)).not.toContain('mbMoraleFlees');
  });

  it('Knopf: nur die SL, nur mit Moralwert', async () => {
    const t = await setup();
    dice.push(2, 3);
    const r = await t.run(t.g, { type: 'mb.morale', characterId: t.ghoul.id });
    expect(keys(r.gm)).toEqual(['mbMoraleHolds']);
    expect(errors((await t.run(t.g, { type: 'mb.morale' })).gm)).toEqual(['mbNoMorale']);
    expect(errors((await t.run(t.a, { type: 'mb.morale' })).alex)).toHaveLength(1);
  });

  it('im Kampf: Initiative W6 + Gewandtheit, Runden am Boden zählen am Zugende', async () => {
    const t = await setup({ agility: 2 });
    const combat = (list: ServerMessage[]) =>
      list.flatMap((m) => (m.type === 'combat' ? [m.state] : [])).at(-1)!;
    const add = await t.run(t.g, {
      type: 'combat.add',
      entries: [{ tokenId: t.grim.token, characterId: t.grim.id, name: 'Grim', hidden: false }],
    });
    dice.push(4);
    const ids = combat(add.gm).combatants.map((c) => c.id);
    const rolled = await t.run(t.g, { type: 'combat.roll', ids });
    expect(combat(rolled.gm).combatants[0]!.initiative).toBe(6);
    await t.run(t.g, { type: 'combat.start' });
    dice.push(2, 1, 1);
    await t.hit(t.grim.token, -6);
    expect(t.sheet(t.grim.id)).toMatchObject({ conditions: ['stunned'], values: { hp: 0 } });
    // Im Kampf läuft die Zeit von selbst.
    expect(errors((await t.run(t.a, { type: 'death.save', as: t.grim.id })).alex)).toEqual([
      'deathTimerAuto',
    ]);
    dice.push(2);
    await t.run(t.g, { type: 'combat.next' });
    expect(t.sheet(t.grim.id)).toMatchObject({ conditions: [], values: { hp: 2 } });
  });

  it('halbe Gruppe gefallen: Die Übrigen prüfen ihre Moral', async () => {
    const t = await setup();
    const made = await t.run(t.g, {
      type: 'character.create',
      name: 'Zweiter',
      templateId: 'morkborg',
      ownerPlayerId: null,
    });
    const { id } = made.gm.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'character' ? [m.item as Character] : [],
    )[0]!;
    await t.run(t.g, {
      type: 'character.update',
      id,
      values: { hp: 5, hpMax: 5, morale: 6 },
    });
    await t.run(t.g, {
      type: 'combat.add',
      entries: [
        { tokenId: t.ghoul.token, characterId: t.ghoul.id, name: 'Ghul', hidden: false },
        { tokenId: null, characterId: id, name: 'Zweiter', hidden: false },
      ],
    });
    await t.run(t.g, { type: 'combat.start' });
    dice.push(6, 6, 6);
    const r = await t.hit(t.ghoul.token, -9);
    const rolls = messages(r.gm).filter((m) => m.i18n?.key === 'mbMoraleYields');
    expect(rolls.map((m) => m.characterName)).toEqual(['Zweiter']);
  });

  it('Flächenschaden: einmal würfeln, auch wenn mehrere zugleich fallen', async () => {
    const t = await setup();
    const foe = (name: string, col: number) =>
      t.make(name, null, col, { hp: 5, hpMax: 5, morale: 6 }, {});
    const foes = [await foe('Zwei', 6), await foe('Drei', 7), await foe('Vier', 8)];
    await t.run(t.g, {
      type: 'combat.add',
      entries: [t.ghoul, ...foes].map((f, i) => ({
        tokenId: f.token,
        characterId: f.id,
        name: `Gegner ${i}`,
        hidden: false,
      })),
    });
    await t.run(t.g, { type: 'combat.start' });
    const r = await t.run(t.g, {
      type: 'token.hpDelta',
      ids: foes.map((f) => f.token),
      delta: -5,
    });
    const rolls = messages(r.gm).filter((m) => m.i18n?.key?.startsWith('mbMorale'));
    expect(rolls.map((m) => m.characterName)).toEqual(['Ghul']);
  });
});

const entry = (name: string, extra: Partial<Character['items'][number]> = {}) => ({
  kind: 'item' as const,
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...extra,
});

describe('Mörk Borg: Waffenbruch, Zweihänder, Last', () => {
  it('Patzer zerbricht die Waffe im Feld; ein aufgehobener Patzer flickt sie', async () => {
    const t = await setup();
    dice.push(1);
    const m = last((await t.swing()).gm);
    expect(t.sheet(t.grim.id).values['weapon']).toBe('✗ Flegel W8');
    expect(errors((await t.swing()).alex)).toEqual(['percentNoAttack']);
    await t.omen(m.id, 'calm');
    expect(t.sheet(t.grim.id).values).toMatchObject({ weapon: 'Flegel W8', omens: 1 });
  });

  it('Waffe im Inventar: ein Stück weniger; neu gewürfelt bleibt es beim zweiten Patzer so', async () => {
    const t = await setup({ weapon: '' });
    const axe = entry('Wurfbeil', { qty: 2, roll: '1d6', weapon: 'str' });
    await t.run(t.g, { type: 'character.update', id: t.grim.id, items: [axe] });
    const qty = () => t.sheet(t.grim.id).items[0]!.qty;
    dice.push(1);
    const r = await t.run(t.a, {
      type: 'mb.attack',
      as: t.grim.id,
      label: 'Wurfbeil',
      targetId: t.ghoul.token,
    });
    expect(qty()).toBe(1);
    // Was zerbrach, steht nur beim Server.
    expect(last(r.bea).attack!.mb).not.toHaveProperty('source');
    const { id } = last(r.gm);
    dice.push(1);
    await t.omen(id, 'reroll');
    expect(qty()).toBe(1);
    dice.push(15, 3, 1);
    await t.omen(id, 'reroll');
    expect(qty()).toBe(2);
  });

  it('verdeckter Patzer der SL mit dem Bogen eines Spielers bleibt geheim', async () => {
    const t = await setup();
    dice.push(1);
    const r = await t.run(t.g, {
      type: 'mb.attack',
      as: t.grim.id,
      label: 'Flegel',
      targetId: t.ghoul.token,
      hidden: true,
    });
    expect(last(r.gm).attack!.mb).toMatchObject({ fumble: true });
    expect(messages(r.alex)).toEqual([]);
    expect(t.sheet(t.grim.id).values['weapon']).toBe('Flegel W8');
  });

  it('Patzer eines Gegners der SL zerbricht nichts', async () => {
    const t = await setup({}, { weapon: 'Keule W6' });
    await t.run(t.g, { type: 'character.update', id: t.grim.id, conditions: [] });
    dice.push(1);
    await t.run(t.g, {
      type: 'mb.attack',
      as: t.ghoul.id,
      label: 'Keule',
      targetId: t.ghoul.token,
    });
    expect(t.sheet(t.ghoul.id).values['weapon']).toBe('Keule W6');
  });

  it('Zweihänder sperrt Kräfte, weggesteckt nicht; ein Angriff zieht ihn', async () => {
    const t = await setup({ powersLeft: 3, presence: 0 });
    const blade = entry('Klinge', { roll: '1d10', weapon: 'str', note: 'Braucht beide Hände.' });
    const cast = () => t.run(t.a, { type: 'spell.check', as: t.grim.id, item: 'Schwarze Flamme' });
    await t.run(t.g, { type: 'character.update', id: t.grim.id, items: [POWER, blade] });
    expect(errors((await cast()).alex)).toEqual(['mbPowerHands']);
    const items = [POWER, { ...blade, equipped: false }];
    await t.run(t.a, { type: 'character.update', id: t.grim.id, items });
    dice.push(15);
    expect(errors((await cast()).alex)).toEqual([]);
    dice.push(2);
    await t.run(t.a, {
      type: 'mb.attack',
      as: t.grim.id,
      label: 'Klinge',
      targetId: t.ghoul.token,
    });
    expect(errors((await cast()).alex)).toEqual(['mbPowerHands']);
  });

  it('Überladen: Nahkampf und Abwehr gegen DR 14', async () => {
    const t = await setup();
    const items = [entry('Steine', { qty: 10 })];
    await t.run(t.g, { type: 'character.update', id: t.grim.id, items });
    expect(last((await t.swing()).gm).attack!.mb!.dr).toBe(14);
    expect(last((await t.bite()).alex).attack!.mb!.dr).toBe(14);
  });
});

describe('Mörk Borg: Omen und Gaben an Proben', () => {
  const ask = async (t: Awaited<ReturnType<typeof setup>>, field: string, dcHidden = false) => {
    const r = await t.run(t.g, {
      type: 'check.request',
      characterIds: [t.grim.id],
      field,
      dc: 12,
      dcHidden,
    });
    return messages(r.gm).find((m) => m.check)!.id;
  };
  const roll = (t: Awaited<ReturnType<typeof setup>>, messageId: string) =>
    t.run(t.a, { type: 'check.roll', messageId, characterIds: [t.grim.id] });
  const checkOf = (list: ServerMessage[]) => messages(list).findLast((m) => m.check)!;

  it('DR −4 rettet, was knapp danebenging, sonst kostet es nichts', async () => {
    const t = await setup();
    const spend = (messageId: string) =>
      t.run(t.a, { type: 'luck.spend', messageId, characterId: t.grim.id, ease: true });
    const far = await ask(t, 'agility');
    dice.push(7);
    await roll(t, far);
    expect(errors((await spend(far)).alex)).toEqual(['mbOmenGone']);
    const near = await ask(t, 'agility');
    dice.push(8);
    await roll(t, near);
    const target = checkOf((await spend(near)).alex).check!.targets[0]!;
    expect(target).toMatchObject({ outcome: 'success', roll: { total: 12, luck: 'omens' } });
    expect(t.sheet(t.grim.id).values['omens']).toBe(1);
  });

  it('DR −4 lässt eine misslungene Kraft doch wirken', async () => {
    const t = await setup({ powersLeft: 2, presence: 0 });
    dice.push(8, 2);
    const r = await t.run(t.a, { type: 'spell.check', as: t.grim.id, item: 'Schwarze Flamme' });
    expect(t.sheet(t.grim.id).values['hp']).toBe(4);
    dice.push(5);
    await t.run(t.a, {
      type: 'luck.spend',
      messageId: checkOf(r.alex).id,
      characterId: t.grim.id,
      ease: true,
    });
    expect(t.sheet(t.grim.id).values).toMatchObject({ hp: 6, dizzy: false, omens: 1 });
  });

  it('Gabe: Die Probe gelingt ohne Omen, verrät aber die verdeckte DR nicht', async () => {
    const t = await setup({ omens: 0 });
    const vow = entry('Schweigegelübde', { kind: 'ability', uses: 1, usesMax: 1 });
    await t.run(t.g, { type: 'character.update', id: t.grim.id, items: [vow] });
    const gift = (messageId: string) =>
      t.run(t.a, {
        type: 'luck.spend',
        messageId,
        characterId: t.grim.id,
        gift: 'Schweigegelübde',
      });
    const wrong = await ask(t, 'agility');
    dice.push(3);
    await roll(t, wrong);
    expect(errors((await gift(wrong)).alex)).toEqual(['mbGiftGone']);
    const right = await ask(t, 'presence', true);
    dice.push(3);
    await roll(t, right);
    const { check } = checkOf((await gift(right)).alex);
    expect(check).not.toHaveProperty('dc');
    expect(check!.targets[0]).toMatchObject({ outcome: 'success', roll: { total: 3 } });
    expect(t.sheet(t.grim.id).items[0]!.uses).toBe(0);
  });
});

describe('Mörk Borg: Gaben im Kampf', () => {
  it('mehr Schaden je Treffer einmal; höchster Schaden rechnet ihn nicht mit', async () => {
    const t = await setup();
    const slime = entry('Krötenschleim', { roll: '1d6', uses: 3, usesMax: 3 });
    await t.run(t.g, { type: 'character.update', id: t.grim.id, items: [slime] });
    dice.push(15, 3, 1);
    const { id: messageId } = last((await t.swing()).gm);
    const smear = (c = t.a) =>
      t.run(c, { type: 'mb.strike', messageId, characterId: t.grim.id, item: 'Krötenschleim' });
    expect(errors((await smear(t.b)).bea)).toEqual(['forbidden']);
    dice.push(4);
    expect(last((await smear()).gm).attack).toMatchObject({ damage: { total: 7 } });
    expect(errors((await smear()).alex)).toEqual(['mbGiftGone']);
    expect(last((await t.omen(messageId, 'max')).gm).attack).toMatchObject({
      damage: { total: 12 },
    });
    expect(t.sheet(t.grim.id).items[0]!.uses).toBe(2);
    // Daneben und wieder getroffen: Die Gabe ist nicht verloren.
    await t.run(t.g, { type: 'character.update', id: t.grim.id, values: { omens: 2 } });
    dice.push(2);
    expect(last((await t.omen(messageId, 'reroll')).gm).attack!.damage).toBeNull();
    dice.push(15, 3);
    expect(last((await t.omen(messageId, 'reroll')).gm).attack).toMatchObject({
      damage: { total: 7 },
    });
  });

  it('Dicke Haut: nur 1 Schaden, mit dem nächsten Kampf wieder da', async () => {
    const t = await setup();
    const hide = entry('Dicke Haut', { kind: 'ability', uses: 1, usesMax: 1 });
    await t.run(t.g, { type: 'character.update', id: t.grim.id, items: [hide] });
    const { id } = last((await t.bite()).alex);
    dice.push(1, 6);
    const m = last((await t.run(t.a, { type: 'mb.defend', messageId: id })).alex);
    const r = await t.run(t.a, {
      type: 'mb.strike',
      messageId: m.id,
      characterId: t.grim.id,
      item: 'Dicke Haut',
    });
    expect(last(r.alex).attack).toMatchObject({ damage: { total: 12 }, targets: [{ armor: 11 }] });
    expect(t.sheet(t.grim.id).items[0]!.uses).toBe(0);
    await t.run(t.g, {
      type: 'combat.add',
      entries: [{ name: 'Grim', tokenId: t.grim.token, characterId: t.grim.id, hidden: false }],
    });
    await t.run(t.g, { type: 'combat.start' });
    expect(t.sheet(t.grim.id).items[0]!.uses).toBe(1);
  });

  it('Heilmittel: Gefährte daneben, stoppt Entzündung; nicht aus der Ferne', async () => {
    const t = await setup();
    const salve = entry('Wundsalbe', { roll: '1d6', uses: 2, usesMax: 2 });
    await t.run(t.g, { type: 'character.update', id: t.grim.id, items: [salve] });
    const pal = await t.make(
      'Bea',
      t.b.state.me.playerId!,
      1,
      { hp: 1, hpMax: 5, infected: true },
      {},
    );
    const use = (targetId: string, c = t.a) =>
      t.run(c, { type: 'mb.use', as: t.grim.id, item: 'Wundsalbe', targetId });
    expect(errors((await use(pal.token, t.b)).bea)).toHaveLength(1);
    expect(errors((await use(t.ghoul.token)).alex)).toEqual(['mbGiftGone']);
    dice.push(6);
    expect(keys((await use(pal.token)).bea)).toContain('mbHealed');
    expect(t.sheet(pal.id).values).toMatchObject({ hp: 5, infected: false });
    expect(t.token(pal.token).hp).toBe(5);
    const at = t.token(pal.token);
    await t.run(t.g, { type: 'token.move', id: at.id, x: at.x - 500, y: at.y });
    expect(errors((await use(pal.token)).alex)).toHaveLength(1);
    const self = await t.run(t.a, { type: 'mb.use', as: t.grim.id, item: 'Wundsalbe' });
    expect(errors(self.alex)).toEqual(['hpFull']);
    expect(t.sheet(t.grim.id).items[0]!.uses).toBe(1);
  });

  it('Predigt nimmt den Gegnern beim nächsten Moralwurf den Mut, ohne sie zu verraten', async () => {
    const t = await setup();
    const book = entry('Brandbibel', { uses: 1, usesMax: 1 });
    await t.run(t.g, { type: 'character.update', id: t.grim.id, items: [book] });
    const early = await t.run(t.a, { type: 'mb.use', as: t.grim.id, item: 'Brandbibel' });
    expect(errors(early.alex)).toEqual(['mbNoFight']);
    await t.run(t.g, {
      type: 'combat.add',
      entries: [{ name: 'Ghul', tokenId: t.ghoul.token, characterId: t.ghoul.id, hidden: false }],
    });
    await t.run(t.g, { type: 'combat.start' });
    const r = await t.run(t.a, { type: 'mb.use', as: t.grim.id, item: 'Brandbibel' });
    expect(keys(r.alex)).toEqual(['mbSermon']);
    const morale = async () =>
      messages((await t.run(t.g, { type: 'mb.morale', characterId: t.ghoul.id })).gm).at(-1)!.i18n;
    dice.push(3, 3, 1);
    expect(await morale()).toEqual({ key: 'mbMoraleFlees', params: { n: 5 } });
    dice.push(3, 3);
    expect(await morale()).toEqual({ key: 'mbMoraleHolds', params: { n: 7 } });
  });
});

describe('Mörk Borg: Verbessern', () => {
  it('nur die SL; Werte steigen und sinken, Schriftrolle kommt in den Bogen', async () => {
    const t = await setup({ strength: 3, toughness: 0, presence: 0 });
    expect(errors((await t.run(t.a, { type: 'mb.improve' })).alex)).toEqual(['forbidden']);
    // 6W10 ≥ 6, +4 TP; Stärke 2 < 3, Rest besser; Fund 6 = weiße Rolle.
    dice.push(1, 1, 1, 1, 1, 1, 4, 2, 2, 2, 2, 6, 1);
    const r = await t.run(t.g, { type: 'mb.improve', characterId: t.grim.id });
    expect(keys(r.bea)).toEqual(['mbImproved', 'mbFindScroll']);
    const c = t.sheet(t.grim.id);
    expect(c.values).toMatchObject({
      hpMax: 10,
      hp: 6,
      strength: 2,
      agility: 1,
      presence: 1,
      toughness: 1,
    });
    expect(c.items.map((x) => x.name)).toEqual(['Schwarze Flamme', 'Geliehener Atem']);
    expect(errors((await t.run(t.g, { type: 'mb.improve', characterId: t.ghoul.id })).gm)).toEqual([
      'mbNobody',
    ]);
  });
});
