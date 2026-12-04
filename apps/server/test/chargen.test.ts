import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ABILITY_ROLL_EXPRESSION,
  SD_ABILITY_ROLL_EXPRESSION,
  sdScoresFromValues,
  scoresFromRoll,
  suggestScores,
  type Character,
  type ChargenChoice,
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
