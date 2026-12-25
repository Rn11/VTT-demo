import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ABILITY_ROLL_EXPRESSION,
  COC_STATS,
  MB_ABILITY_ROLL_EXPRESSION,
  MB_RANDOM_CHOICE,
  SD_ABILITY_ROLL_EXPRESSION,
  cocAgedScores,
  eduRollExpression,
  mbScoresFromValues,
  sdScoresFromValues,
  sdSpellKey,
  sdSpellOptions,
  scoresFromRoll,
  suggestScores,
  type Character,
  type Chargen2024Choice,
  type ChargenChoice,
  type CocChoice,
  type CocScores,
  type DgChoice,
  type MbChoice,
  type SdChoice,
  type ServerMessage,
} from '@vtt/shared';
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

const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? (m.item as Character) : null;
const errCode = (m: ServerMessage) => (m.type === 'error' ? m.code : null);

const fighter: ChargenChoice = {
  species: 'hillDwarf',
  cls: 'fighter',
  background: 'acolyte',
  method: 'standard',
  scores: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 },
  skills: ['athletics', 'perception'],
  pack: 0,
  cantrips: [],
  spells: [],
};

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = g.state.players.find((p) => p.name === 'Alex')!.id;
  return { g, a, alexId };
}

describe('Geführte Charaktererstellung', () => {
  it('Spieler baut fertigen Bogen: Werte, Sinne, Ausrüstung angelegt, RK', async () => {
    const { a, alexId } = await setup();
    const got = await a.act(
      { type: 'character.build', name: 'Brom', ownerPlayerId: null, choice: fighter, lang: 'de' },
      (m) => charOf(m)?.name === 'Brom',
    );
    const c = charOf(got)!;
    expect(c.ownerPlayerId).toBe(alexId);
    expect(c.templateId).toBe('dnd5e');
    expect(c.values).toMatchObject({
      class: 'Kämpfer 1',
      species: 'Hügelzwerg',
      con: 16,
      wis: 13,
      hpMax: 14,
      darkvision: 18,
      dmgResist: 'Gift',
      saveStr: 4,
      athletics: 4,
      insight: 3,
      ac: 18,
      acAuto: true,
    });
    expect(c.items.find((i) => i.name === 'Kettenpanzer')?.equipped).toBe(true);
    expect(c.items.find((i) => i.name === 'Langschwert')?.weapon).toBe('str');
  });

  it('Zauberwirker erhält Zauber und Plätze; NSC bleibt beim Spieler unsichtbar', async () => {
    const { g, a } = await setup();
    const since = a.messages.length;
    const got = await g.act(
      {
        type: 'character.build',
        name: 'Mira',
        ownerPlayerId: null,
        lang: 'en',
        choice: {
          ...fighter,
          species: 'tiefling',
          cls: 'warlock',
          skills: ['arcana', 'deception'],
          cantrips: ['eldritch-blast', 'mage-hand'],
          spells: ['hellish-rebuke', 'charm-person'],
        },
      },
      (m) => charOf(m)?.name === 'Mira',
    );
    const c = charOf(got)!;
    expect(c.ownerPlayerId).toBeNull();
    const seen = await a.settle(since);
    expect(seen.some((m) => charOf(m)?.id === c.id)).toBe(false);
    expect(c.values).toMatchObject({ class: 'Warlock 1', slotMax1: 1, slot1: 1 });
    expect(c.items.map((i) => i.name)).toEqual(
      expect.arrayContaining(['Eldritch Blast', 'Thaumaturgy', 'Hellish Rebuke']),
    );
  });

  it('lehnt ungültige Wahl mit Code ab', async () => {
    const { a } = await setup();
    const bad = await a.act(
      {
        type: 'character.build',
        name: 'X',
        ownerPlayerId: null,
        choice: { ...fighter, scores: { ...fighter.scores, str: 18 } },
      },
      (m) => errCode(m) !== null,
    );
    expect(errCode(bad)).toBe('chargenScores');
    const skills = await a.act(
      {
        type: 'character.build',
        name: 'X',
        ownerPlayerId: null,
        choice: { ...fighter, skills: ['insight', 'perception'] },
      },
      (m) => errCode(m) !== null,
    );
    expect(errCode(skills)).toBe('chargenSkills');
  });

  it('4W6: nur mit eigenem Serverwurf', async () => {
    const { a } = await setup();
    const build = (scores: ChargenChoice['scores']) =>
      a.act(
        {
          type: 'character.build',
          name: 'Rolf',
          ownerPlayerId: null,
          choice: { ...fighter, method: 'roll', scores },
        },
        (m) => errCode(m) !== null || charOf(m)?.name === 'Rolf',
      );
    const fake = { str: 18, dex: 18, con: 18, int: 18, wis: 18, cha: 18 };
    expect(errCode(await build(fake))).toBe('chargenScores');
    const rolled = await a.act(
      { type: 'dice.roll', expression: ABILITY_ROLL_EXPRESSION },
      (m) => m.type === 'message' && m.item.roll?.expression === ABILITY_ROLL_EXPRESSION,
    );
    const values = scoresFromRoll(
      (rolled as Extract<ServerMessage, { type: 'message' }>).item.roll!,
    );
    const ok = await build(suggestScores('fighter', values));
    expect(charOf(ok)?.name).toBe('Rolf');
    // Wurf verbraucht: zweiter Charakter braucht neuen Wurf.
    expect(errCode(await build(suggestScores('fighter', values)))).toBe('chargenScores');
  });
});

describe('Geführte Erstellung Shadowdark', () => {
  const sdChoice = (scores: SdChoice['scores']): SdChoice => ({
    ancestry: 'halfling',
    cls: 'priest',
    alignment: 'neutral',
    background: 'custom',
    backgroundName: 'Kerzenzieher',
    deity: 'Die Flamme',
    scores,
    spells: ['light', 'blessing'],
  });
  const rollFor = async (c: Client) => {
    const rolled = await c.act(
      { type: 'dice.roll', expression: SD_ABILITY_ROLL_EXPRESSION },
      (m) => m.type === 'message' && m.item.roll?.expression === SD_ABILITY_ROLL_EXPRESSION,
    );
    const roll = (rolled as Extract<ServerMessage, { type: 'message' }>).item.roll!;
    return sdScoresFromValues(scoresFromRoll(roll))!;
  };

  it('Spieler: Werte nur in Wurfreihenfolge, Server würfelt TP/Talent/Gold öffentlich', async () => {
    const { a, alexId } = await setup();
    const scores = await rollFor(a);
    const build = (s: SdChoice['scores']) =>
      a.act(
        {
          type: 'character.buildShadowdark',
          name: 'Pip',
          ownerPlayerId: null,
          choice: sdChoice(s),
        },
        (m) => errCode(m) !== null || charOf(m)?.name === 'Pip',
      );
    // Vertauschte Reihenfolge gilt nicht (außer bei gleichen Werten).
    const swapped = { ...scores, str: scores.cha, cha: scores.str };
    if (swapped.str !== scores.str) expect(errCode(await build(swapped))).toBe('chargenScores');
    const since = a.messages.length;
    const c = charOf(await build(scores))!;
    expect(c.ownerPlayerId).toBe(alexId);
    expect(c.templateId).toBe('shadowdark');
    expect(c.values).toMatchObject({
      class: 'Priester',
      ancestry: 'Halbling',
      level: 1,
      background: 'Kerzenzieher',
      deity: 'Die Flamme',
    });
    expect(Number(c.values['hpMax'])).toBeGreaterThanOrEqual(1);
    expect(c.items.map((i) => i.name)).toEqual(
      expect.arrayContaining(['Streitkolben', 'Licht', 'Segen', 'Zauberprobe', 'Unscheinbar']),
    );
    const seen = await a.settle(since);
    expect(
      seen.some((m) => m.type === 'message' && m.item.i18n?.key === 'logSdBuilt' && !m.item.hidden),
    ).toBe(true);
    // Wurf verbraucht: gleicher Wurf ergibt keinen zweiten Charakter.
    expect(errCode(await build(scores))).toBe('chargenScores');
  });

  it('Shadowdark: Stufe 3 mit zwei Talenten und Zaubern der Stufe 2', async () => {
    const { a } = await setup();
    const scores = await rollFor(a);
    const choice = {
      ...sdChoice(scores),
      ...{ level: 3, levelHp: 'roll' as const },
      spells: [
        ...sdSpellOptions('priest').slice(0, 3),
        ...sdSpellOptions('priest', 2).slice(0, 1),
      ].map(sdSpellKey),
    };
    const got = await a.act(
      { type: 'character.buildShadowdark', name: 'Pip', ownerPlayerId: null, choice },
      (m) => errCode(m) !== null || charOf(m)?.name === 'Pip',
    );
    expect(charOf(got)!.values).toMatchObject({ level: 3 });
    expect(String(charOf(got)!.values['talents']).match(/\(2W6:/g)).toHaveLength(2);
  });

  it('NSC der SL: Bogen und Protokoll bleiben beim Spieler unsichtbar; falsche Zauber abgelehnt', async () => {
    const { g, a } = await setup();
    const scores = await rollFor(g);
    const bad = await g.act(
      {
        type: 'character.buildShadowdark',
        name: 'X',
        ownerPlayerId: null,
        choice: { ...sdChoice(scores), spells: ['frost-dart', 'light'] },
      },
      (m) => errCode(m) !== null,
    );
    expect(errCode(bad)).toBe('chargenSpells');
    const since = a.messages.length;
    const got = await g.act(
      {
        type: 'character.buildShadowdark',
        name: 'Vex',
        ownerPlayerId: null,
        choice: sdChoice(scores),
      },
      (m) => charOf(m)?.name === 'Vex',
    );
    const c = charOf(got)!;
    expect(c.ownerPlayerId).toBeNull();
    const seen = await a.settle(since);
    expect(seen.some((m) => charOf(m)?.id === c.id)).toBe(false);
    expect(seen.some((m) => m.type === 'message' && m.item.i18n?.key === 'logSdBuilt')).toBe(false);
  });
});

describe('Höher einsteigen', () => {
  const levels = [
    { cls: 'fighter' },
    { cls: 'fighter', sub: 'Champion' },
    { cls: 'fighter', asi: { plus: ['str', 'str'] as ['str', 'str'] } },
    { cls: 'fighter' },
  ];
  const isLog = (m: ServerMessage) => m.type === 'message' && m.item.i18n?.key === 'logStartLevel';

  it('D&D: ein Bogen auf Stufe 5, gewürfelte TP im Protokoll', async () => {
    const { a, alexId } = await setup();
    const since = a.messages.length;
    const got = await a.act(
      {
        type: 'character.build',
        ...{ name: 'Brom', ownerPlayerId: null, choice: fighter, lang: 'de' },
        ...{ levels, levelHp: 'roll' },
      },
      (m) => errCode(m) !== null || charOf(m)?.name === 'Brom',
    );
    const c = charOf(got)!;
    expect(c.ownerPlayerId).toBe(alexId);
    expect(c.values).toMatchObject({ class: 'Kämpfer (Champion) 5', prof: 3, xp: 6500 });
    // Stufe 1: 14, danach 4 × (W10 + 3 KO + 1 Zwerg).
    expect(Number(c.values['hpMax'])).toBeGreaterThanOrEqual(14 + 4 * 5);
    expect(Number(c.values['hpMax'])).toBeLessThanOrEqual(14 + 4 * 14);
    expect(c.values['hp']).toBe(c.values['hpMax']);
    const log = (await a.settle(since)).filter(isLog);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ item: { hidden: false } });
  });

  it('Echte Würfel: erst fragen, dann mit den Augen bauen', async () => {
    const { g, a } = await setup();
    await g.act({ type: 'rights.update', rights: { ownDice: true } }, () => true);
    const msg = {
      type: 'character.build' as const,
      ...{ name: 'Brom', ownerPlayerId: null, choice: fighter },
      ...{ levels, levelHp: 'roll' as const },
    };
    const ask = await a.act(msg, (m) => m.type === 'dice.ask' || charOf(m) !== null);
    expect(ask).toMatchObject({
      type: 'dice.ask',
      parts: levels.map(() => ({ expression: '1d10' })),
    });
    const got = await a.act({ ...msg, hand: [1, 2, 3, 10] }, (m) => charOf(m)?.name === 'Brom');
    expect(charOf(got)!.values['hpMax']).toBe(14 + 16 + 4 * 4);
  });

  it('unpassende Wahl legt nichts an; NSC bleibt den Spielern verborgen', async () => {
    const { g, a } = await setup();
    const since = a.messages.length;
    const build = (extra: object) =>
      g.act(
        {
          type: 'character.build',
          ...{ name: 'Vex', ownerPlayerId: null, choice: fighter },
          ...extra,
        },
        (m) => errCode(m) !== null || charOf(m)?.name === 'Vex',
      );
    const bad = await build({ levels: [{ cls: 'wizard', spells: ['wish'] }] });
    expect(errCode(bad)).toBe('levelUpSpells');
    expect(charOf(await build({ levels }))!.ownerPlayerId).toBeNull();
    const seen = await a.settle(since);
    expect(seen.some((m) => isLog(m) || charOf(m) !== null)).toBe(false);
  });
});

describe('Geführte Erstellung Mörk Borg', () => {
  const build = (c: Client, choice: MbChoice, name: string | null = null) =>
    c.act(
      { type: 'character.buildMorkBorg', name, ownerPlayerId: null, choice },
      (m) => errCode(m) !== null || charOf(m)?.templateId === 'morkborg',
    );
  const isLog = (m: ServerMessage) => m.type === 'message' && m.item.i18n?.key === 'logMbBuilt';

  it('Spieler: ein Klick ergibt einen fertigen eigenen Bogen mit Namen', async () => {
    const { a, alexId } = await setup();
    const since = a.messages.length;
    const c = charOf(await build(a, MB_RANDOM_CHOICE))!;
    expect(c.ownerPlayerId).toBe(alexId);
    expect(c.name).not.toBe('');
    expect(Number(c.values['hpMax'])).toBeGreaterThanOrEqual(1);
    expect(Number(c.values['omens'])).toBeGreaterThanOrEqual(1);
    expect(c.items.length).toBeGreaterThan(2);
    expect((await a.settle(since)).some((m) => isLog(m))).toBe(true);
  });

  it('vorab gewürfelte Werte müssen stimmen und gelten nur einmal', async () => {
    const { a } = await setup();
    const top = { strength: 18, agility: 18, presence: 18, toughness: 18 };
    const pick = (scores: MbChoice['scores']): MbChoice => ({
      ...MB_RANDOM_CHOICE,
      scores,
      cls: 'butcher',
      gift: 1,
    });
    expect(errCode(await build(a, pick(top), 'Grim'))).toBe('chargenScores');
    const rolled = await a.act(
      { type: 'dice.roll', expression: MB_ABILITY_ROLL_EXPRESSION },
      (m) => m.type === 'message' && m.item.roll?.expression === MB_ABILITY_ROLL_EXPRESSION,
    );
    const roll = (rolled as Extract<ServerMessage, { type: 'message' }>).item.roll!;
    const scores = mbScoresFromValues(scoresFromRoll(roll))!;
    // Unpassende Wahl verbraucht den Wurf nicht.
    expect(errCode(await build(a, { ...pick(scores), cls: 'nobody' }, 'Grim'))).toBe(
      'chargenChoice',
    );
    const c = charOf(await build(a, pick(scores), 'Grim'))!;
    expect(c.name).toBe('Grim');
    expect(c.values).toMatchObject({ class: 'Schlachtknecht', omenDie: 2 });
    expect(c.items.map((i) => i.name)).toContain('Dicke Haut');
    expect(errCode(await build(a, pick(scores), 'Grim'))).toBe('chargenScores');
  });

  it('NSC der SL bleibt samt Protokoll beim Spieler unsichtbar', async () => {
    const { g, a } = await setup();
    const since = a.messages.length;
    const c = charOf(await build(g, MB_RANDOM_CHOICE))!;
    expect(c.ownerPlayerId).toBeNull();
    const seen = await a.settle(since);
    expect(seen.some((m) => charOf(m)?.id === c.id || isLog(m))).toBe(false);
  });
});

describe('Geführte Erstellung Call of Cthulhu und Delta Green', () => {
  const standard = { str: 50, con: 60, dex: 70, app: 50, pow: 60, siz: 50, int: 80, edu: 40 };
  const coc = (scores: CocScores, method: CocChoice['method']): CocChoice => ({
    system: 'coc7',
    method,
    scores,
    age: 30,
    occupation: 'journalist',
    work: { credit: 10, library: 20 },
    hobby: { swim: 10 },
  });
  const build = (c: Client, name: string, choice: CocChoice | DgChoice) =>
    c.act(
      { type: 'character.buildInvestigator', name, ownerPlayerId: null, choice },
      (m) => errCode(m) !== null || charOf(m)?.name === name,
    );
  const luckLog = (ms: ServerMessage[]) =>
    ms.filter((m) => m.type === 'message' && m.item.i18n?.key === 'logInvLuck');

  it('Spieler: gewürfelte Werte nur aus eigenem Wurf, einmal, Glück öffentlich', async () => {
    const { a, alexId } = await setup();
    expect(errCode(await build(a, 'Ivy', coc(standard, 'roll')))).toBe('chargenScores');
    const rolled = await a.act(
      { type: 'dice.roll', expression: COC_STATS.rollExpression },
      (m) => m.type === 'message' && m.item.roll?.expression === COC_STATS.rollExpression,
    );
    const values = COC_STATS.fromRoll(
      scoresFromRoll((rolled as Extract<ServerMessage, { type: 'message' }>).item.roll!),
    );
    const scores = Object.fromEntries(COC_STATS.keys.map((k, i) => [k, values[i]!])) as CocScores;
    const since = a.messages.length;
    const c = charOf(await build(a, 'Ivy', coc(scores, 'roll')))!;
    expect(c).toMatchObject({ ownerPlayerId: alexId, templateId: 'coc7' });
    expect(c.values).toMatchObject({ ...scores, occupation: 'Journalist', library: 40 });
    const luck = Number(c.values['luck']);
    expect(luck % 5).toBe(0);
    expect(luck).toBeGreaterThanOrEqual(15);
    expect(luck).toBeLessThanOrEqual(90);
    expect(luckLog(await a.settle(since))).toHaveLength(1);
    expect(errCode(await build(a, 'Ivy', coc(scores, 'roll')))).toBe('chargenScores');
  });

  it('Bildungswurf zählt nur aus eigenem Wurf und nur einmal', async () => {
    const { a } = await setup();
    const older = { ...coc(standard, 'standard'), age: 45, ageLoss: { str: 5 } };
    expect(errCode(await build(a, 'Alt', { ...older, eduRoll: [100, 10, 100, 10] }))).toBe(
      'chargenScores',
    );
    const expression = eduRollExpression(45);
    const rolled = await a.act(
      { type: 'dice.roll', expression },
      (m) => m.type === 'message' && m.item.roll?.expression === expression,
    );
    const eduRoll = scoresFromRoll(
      (rolled as Extract<ServerMessage, { type: 'message' }>).item.roll!,
    );
    expect(eduRoll).toHaveLength(4);
    const choice = { ...older, eduRoll };
    // Falsch verteilter Abzug verbraucht den Wurf nicht.
    expect(errCode(await build(a, 'Alt', { ...choice, ageLoss: {} }))).toBe('chargenAge');
    const c = charOf(await build(a, 'Alt', choice))!;
    expect(c.values).toMatchObject({ str: 45, app: 45, edu: cocAgedScores(choice).edu });
    expect(errCode(await build(a, 'Alt', choice))).toBe('chargenScores');
  });

  it('NSC der SL bleibt samt Glückswurf verborgen; zu viele Punkte abgelehnt', async () => {
    const { g, a } = await setup();
    const choice = coc(standard, 'standard');
    expect(errCode(await build(g, 'X', { ...choice, work: { credit: 10, library: 200 } }))).toBe(
      'chargenPoints',
    );
    const since = a.messages.length;
    const c = charOf(await build(g, 'Kultist', choice))!;
    expect(c.ownerPlayerId).toBeNull();
    const seen = await a.settle(since);
    expect(seen.some((m) => charOf(m)?.id === c.id)).toBe(false);
    expect(luckLog(seen)).toEqual([]);
  });

  it('SL darf verdeckt würfeln, Spieler nicht', async () => {
    const { g, a } = await setup();
    for (const c of [g, a]) {
      const since = a.messages.length;
      const rolled = await c.act(
        { type: 'dice.roll', expression: COC_STATS.rollExpression, hidden: true },
        (m) => m.type === 'message' && m.item.roll?.expression === COC_STATS.rollExpression,
      );
      const values = COC_STATS.fromRoll(
        scoresFromRoll((rolled as Extract<ServerMessage, { type: 'message' }>).item.roll!),
      );
      const scores = Object.fromEntries(COC_STATS.keys.map((k, i) => [k, values[i]!])) as CocScores;
      const got = await build(c, 'Schatten', coc(scores, 'roll'));
      if (c === a) expect(errCode(got)).toBe('chargenScores');
      else {
        expect(charOf(got)?.name).toBe('Schatten');
        expect((await a.settle(since)).some((m) => m.type === 'message')).toBe(false);
      }
    }
  });

  it('Delta Green: Bogen ohne Glückswurf', async () => {
    const { a } = await setup();
    const since = a.messages.length;
    const c = charOf(
      await build(a, 'Cole', {
        system: 'deltagreen',
        method: 'points',
        scores: { str: 12, con: 12, dex: 12, int: 12, pow: 12, cha: 12 },
        age: 35,
        profession: 'soldier',
        picks: [],
        bonus: Array.from({ length: 8 }, (_, i) => (i % 2 ? 'search' : 'swim')),
        bonds: ['Tochter'],
      }),
    )!;
    expect(c.templateId).toBe('deltagreen');
    expect(c.values).toMatchObject({ san: 60, bp: 48, search: 80, bonds: 'Tochter: 12' });
    expect(luckLog(await a.settle(since))).toEqual([]);
  });
});

describe('Geführte Erstellung und Aufstieg 2024', () => {
  const orc: Chargen2024Choice = {
    species: 'orc',
    cls: 'fighter',
    background: 'soldier',
    backgroundFeat: { pick: 'savageAttacker' },
    boost: ['str', 'str', 'con'],
    backgroundPack: 0,
    method: 'standard',
    scores: fighter.scores,
    skills: ['perception', 'survival'],
    languages: ['orc', 'dwarvish'],
    style: 'defense',
    masteries: ['greatsword'],
    pack: 0,
    cantrips: [],
    spells: [],
  };
  const build = (choice: Chargen2024Choice, name = 'Grom') =>
    ({ type: 'character.build2024', name, ownerPlayerId: null, choice, lang: 'de' }) as const;

  it('nur im passenden Regelstand; Spieler baut und steigt nach 2024 auf', async () => {
    const { g, a, alexId } = await setup();
    const wrong = await a.act(build(orc), (m) => m.type === 'error');
    expect(errCode(wrong)).toBe('chargenEdition');

    await g.act(
      { type: 'edition.set', edition: '2024' },
      (m) => m.type === 'upsert' && m.kind === 'adventure',
    );
    const blank = await g.act(
      { type: 'character.create', name: 'Leer', templateId: 'dnd5e', ownerPlayerId: null },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    expect(blank).toMatchObject({ item: { values: { rulesEdition: '2024' } } });
    const old = await a.act(
      { type: 'character.build', name: 'Brom', ownerPlayerId: null, choice: fighter, lang: 'de' },
      (m) => m.type === 'error',
    );
    expect(errCode(old)).toBe('chargenEdition');
    const bad = await a.act(
      build({ ...orc, boost: ['cha', 'str', 'con'] }),
      (m) => m.type === 'error',
    );
    expect(errCode(bad)).toBe('chargenChoice');

    const c = charOf(await a.act(build(orc), (m) => charOf(m)?.name === 'Grom'))!;
    expect(c.ownerPlayerId).toBe(alexId);
    expect(c.values).toMatchObject({ rulesEdition: '2024', str: 17, mastery1: 'greatsword' });

    const up = (level: string) => (m: ServerMessage) =>
      String(charOf(m)?.values['class'] ?? '').endsWith(level);
    const step = { type: 'character.levelUp', id: c.id, cls: 'fighter', hp: 'average' } as const;
    await a.act(step, up(' 2'));
    await a.act({ ...step, sub: 'Champion' }, up(' 3'));
    const no = await a.act(
      { ...step, asi: { pick: 'fate', ability: 'str' } },
      (m) => m.type === 'error',
    );
    expect(errCode(no)).toBe('levelUpFeat');
    const four = charOf(
      await a.act({ ...step, asi: { pick: 'grappler', ability: 'str' } }, up(' 4')),
    )!;
    expect(four.values['str']).toBe(18);
    expect(String(four.values['features'])).toContain('Ringer (ST +1)');
    const uses = (re: RegExp) => four.items.find((it) => re.test(it.name))?.usesMax;
    expect(uses(/^Durchatmen/)).toBe(3);
    expect(uses(/^Tatendrang/)).toBe(1);
  });
});
