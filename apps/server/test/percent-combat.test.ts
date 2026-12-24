import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Character, ClientMessage, Message, ServerMessage, Token } from '@vtt/shared';
import { getOne, toCharacter } from '../src/repo';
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

const weapon = (name: string, roll: string, note: string) => ({
  kind: 'item' as const,
  name,
  qty: 1,
  note,
  roll,
  uses: null,
  usesMax: null,
});
const KNIFE = weapon('Messer', '1d4', 'Nahkampf');
const GUN = weapon('Revolver', '1d10', 'Faustfeuerwaffe, 3 m');
const IVY = { brawl: 50, dodge: 40, handgun: 50, con: 50, siz: 50, str: 50, dex: 60, hp: 10 };
const CULTIST = { ...IVY, brawl: 47, dodge: 33, dex: 45, armor: 2 };

/** Ivy (Alex) neben einem Kultisten der SL; Bea schaut zu. */
async function setup(templateId = 'coc7', o: { distance?: number; hiddenNpc?: boolean } = {}) {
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
  /** Schickt und liefert, was die drei danach empfangen. */
  const run = async (c: Client, msg: ClientMessage) => {
    const since = [g, a, b].map((x) => x.messages.length);
    c.send(msg);
    await c.settle(0, 0);
    const [gm_, alex, bea] = [g, a, b].map((x, i) => x.messages.slice(since[i]));
    return { gm: gm_!, alex: alex!, bea: bea! };
  };
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  await run(g, { type: 'fog.update', sceneId: scene.id, enabled: false });
  const cell = scene.gridSize;
  const fighter = async (
    name: string,
    owner: string | null,
    values: Record<string, number>,
    col: number,
    hidden = false,
  ) => {
    const made = await run(g, {
      type: 'character.create',
      name,
      templateId,
      ownerPlayerId: owner,
    });
    const { id } = made.gm.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'character' ? [m.item as Character] : [],
    )[0]!;
    await run(g, { type: 'character.update', id, values, items: [KNIFE, GUN] });
    const placed = await run(g, {
      type: 'token.create',
      sceneId: scene.id,
      name,
      assetId: null,
      color: '#aa3333',
      x: (col + 60) * cell + cell / 2,
      y: 62 * cell + cell / 2,
      size: 1,
      hidden,
      ownerPlayerId: owner,
    });
    const token = placed.gm.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'token' ? [m.item as Token] : [],
    )[0]!;
    await run(g, { type: 'token.update', id: token.id, characterId: id });
    return { id, token: token.id };
  };
  const ivy = await fighter('Ivy', a.state.me.playerId!, IVY, 2);
  const npc = await fighter('Kultist', null, CULTIST, 2 + (o.distance ?? 1), o.hiddenNpc);
  const sheet = (id: string) => getOne(srv.db, 'characters', toCharacter, id, adv.id)!;
  const attack = (c: Client, as: string, targetId: string, label = 'Messer', extra = {}) =>
    run(c, { type: 'percent.attack', as, label, targetId, ...extra });
  const defend = (
    c: Client,
    m: Message,
    choice: 'dodge' | 'fight' | 'dive' | 'none',
    thrown: number[] = [],
    label?: string,
  ) => {
    dice.push(...thrown);
    return run(c, { type: 'percent.defend', messageId: m.id, choice, ...(label ? { label } : {}) });
  };
  return { g, a, b, ivy, npc, run, sheet, attack, defend };
}

const last = (list: ServerMessage[]) => messages(list).at(-1)!;

const entry = (f: { id: string; token: string }) => ({
  name: 'Figur',
  tokenId: f.token,
  characterId: f.id,
  hidden: false,
});

describe('Nahkampf mit Verteidigung', () => {
  it('sagt an, wartet auf das Ziel und würfelt dann beide Seiten', async () => {
    const { a, g, ivy, npc, attack, defend, sheet } = await setup();
    const said = last((await attack(a, ivy.id, npc.token)).gm);
    expect(said).toMatchObject({ roll: null, attack: { duel: { open: true } } });
    // Angriff 20 (schwierig), Ausweichen 30 (normal), Schaden 3.
    const done = last((await defend(g, said, 'dodge', [20, 30, 3])).gm);
    expect(done).toMatchObject({
      characterName: 'Ivy',
      target: 50,
      roll: { total: 20 },
      attack: {
        damage: { total: 3 },
        targets: [{ outcome: 'hit', armor: 2 }],
        duel: { level: 2, defense: { choice: 'dodge', level: 1 } },
      },
    });
    expect(sheet(ivy.id).values['tick_brawl']).toBe(true);
  });

  it('Gewehr ohne Bogenfeld: Haken an der Textzeile', async () => {
    const { a, g, ivy, npc, attack, run, sheet } = await setup('coc7', { distance: 4 });
    await run(g, {
      type: 'character.update',
      id: ivy.id,
      values: { otherSkills: 'Schusswaffen (Gewehr) 60 %' },
      items: [weapon('Flinte', '2d6', 'Gewehr, 50 m')],
    });
    // Weiter weg als nächste Nähe: Bonuswürfel gäben keinen Haken.
    dice.push(30);
    await attack(a, ivy.id, npc.token, 'Flinte');
    expect(sheet(ivy.id).values['otherSkills']).toBe('Schusswaffen (Gewehr) 60 % ✓');
  });

  it('Zurückschlagen trifft den Angreifer', async () => {
    const { a, g, ivy, npc, attack, defend } = await setup();
    const said = last((await attack(g, npc.id, ivy.token)).gm);
    const done = last((await defend(a, said, 'fight', [90, 40, 2])).gm);
    expect(done.attack).toMatchObject({
      damage: { total: 2 },
      duel: { counter: true, defense: { weapon: 'Messer' } },
      targets: [
        { tokenId: ivy.token, outcome: 'miss' },
        { tokenId: npc.token, outcome: 'hit', armor: 2 },
      ],
    });
  });

  it('nur das Ziel und die SL verteidigen, und nur einmal', async () => {
    const { a, b, g, ivy, npc, attack, defend } = await setup();
    const said = last((await attack(a, ivy.id, npc.token)).gm);
    expect(errors((await defend(a, said, 'none')).alex)).toEqual(['forbidden']);
    expect(errors((await defend(b, said, 'none')).bea)).toEqual(['forbidden']);
    await defend(g, said, 'none');
    expect(errors((await defend(g, said, 'none')).gm)).toEqual(['reactionExpired']);
  });

  it('Spieler greifen nur mit eigenen Bögen, echten Waffen und in Reichweite an', async () => {
    const { a, ivy, npc, attack } = await setup('coc7', { distance: 3 });
    expect(errors((await attack(a, npc.id, ivy.token)).alex)).toHaveLength(1);
    expect(errors((await attack(a, ivy.id, npc.token, 'Kanone')).alex)).toEqual([
      'percentNoAttack',
    ]);
    expect(errors((await attack(a, ivy.id, npc.token)).alex)).toEqual(['outOfReach']);
  });

  it('Überzahl: Wer sich schon gewehrt hat, gibt dem nächsten Angriff einen Bonuswürfel', async () => {
    const { a, g, ivy, npc, attack, defend, run } = await setup();
    await run(g, { type: 'combat.start' });
    await run(g, { type: 'combat.add', entries: [entry(ivy), entry(npc)] });
    const hit = async () => {
      const said = last((await attack(g, npc.id, ivy.token)).gm);
      return last((await defend(a, said, 'dodge')).gm);
    };
    expect((await hit()).attack?.duel?.reasons).toBeUndefined();
    const second = await hit();
    expect(second.attack?.duel?.reasons).toEqual(['outnumbered']);
    expect(second.roll?.expression).toBe('d100b1');
  });
});

describe('Fernkampf', () => {
  it('würfelt sofort; Entfernung verlangt einen schwierigen Erfolg', async () => {
    // 4 Felder = 6 m bei 3 m Grundreichweite.
    const { a, ivy, npc, attack } = await setup('coc7', { distance: 4 });
    dice.push(40);
    const m = last((await attack(a, ivy.id, npc.token, 'Revolver')).gm);
    expect(m.attack).toMatchObject({
      kind: 'ranged',
      targets: [{ outcome: 'miss' }],
      duel: { need: 'hard', reasons: ['far'], level: 1 },
    });
  });

  it('Delta Green: weite Entfernung kostet 20 %', async () => {
    const { a, ivy, npc, attack, run, g } = await setup('deltagreen', { distance: 4 });
    await run(g, { type: 'character.update', id: ivy.id, values: { firearms: 60 } });
    dice.push(41);
    const m = last((await attack(a, ivy.id, npc.token, 'Revolver')).gm);
    expect(m).toMatchObject({ target: 40, attack: { targets: [{ outcome: 'miss' }] } });
  });
});

describe('Sichtbarkeit', () => {
  it('Spieler sehen weder Werte noch Panzerung der SL-Figur', async () => {
    const { a, g, ivy, npc, attack, defend } = await setup();
    const said = await attack(a, ivy.id, npc.token);
    expect(JSON.stringify(said.alex)).not.toContain('pending');
    expect(last(said.alex).attack?.duel).not.toHaveProperty('defender');
    const done = await defend(g, last(said.gm), 'dodge', [20, 30, 3]);
    const seen = last(done.alex);
    expect(seen.attack?.duel?.defense).toMatchObject({ level: 1, roll: null, target: null });
    expect(seen.attack?.targets[0]).not.toHaveProperty('armor');

    const back = await attack(g, npc.id, ivy.token);
    expect(last(back.alex).attack?.duel?.defender).toBe(ivy.id);
    const hit = last((await defend(a, last(back.gm), 'none', [20, 3])).alex);
    expect(hit.target).toBeNull();
    expect(last(done.gm).attack?.duel?.defense?.target).toBe(33);
  });

  it('verstecktes Ziel: Spieler können es nicht angreifen und erfahren nichts vom Treffer', async () => {
    const { a, g, ivy, npc, attack } = await setup('coc7', { hiddenNpc: true, distance: 2 });
    expect(errors((await attack(a, ivy.id, npc.token, 'Revolver')).alex)).toEqual(['notFound']);
    // Nächste Nähe: Einer 1, Zehner 0 und 5 = 01; Schaden 10 + 3.
    dice.push(1, 0, 5, 3);
    const shot = await attack(g, ivy.id, npc.token, 'Revolver');
    expect(last(shot.gm).attack?.duel?.extreme).toBe(true);
    const seen = last(shot.bea);
    expect(seen.attack).toMatchObject({ targets: [], damage: null, crit: false });
    expect(seen.attack?.duel).not.toHaveProperty('extreme');
    expect(JSON.stringify(shot.bea)).not.toContain('Kultist');
  });
});

it('verdeckt stehende Spielerfigur: Besitzer kann sich wehren, andere erfahren nichts', async () => {
  const { a, b, g, ivy, npc, attack, defend, run } = await setup();
  await run(g, { type: 'token.update', id: ivy.token, hidden: true });
  const said = await attack(g, npc.id, ivy.token);
  expect(last(said.alex).attack).toMatchObject({
    targets: [{ tokenId: ivy.token }],
    duel: { open: true, defender: ivy.id },
  });
  // Dass es seine Figur ist, erfährt nur er selbst.
  expect(last(said.alex).attack?.duel?.owner).toBeTruthy();
  expect(last(said.bea).attack).toMatchObject({ targets: [] });
  expect(last(said.bea).attack?.duel).not.toHaveProperty('owner');
  expect(errors((await defend(b, last(said.gm), 'dodge')).bea)).toEqual(['forbidden']);
  expect(errors((await defend(a, last(said.gm), 'dodge')).alex)).toEqual([]);
});

describe('Wunden', () => {
  const hurt = (id: string, delta: number): ClientMessage => ({
    type: 'token.hpDelta',
    ids: [id],
    delta,
  });

  it('schwere Wunde: zu Boden, misslungene Konstitution = bewusstlos; Rücknahme hebt alles auf', async () => {
    const { g, ivy, run, sheet } = await setup();
    dice.push(90);
    const seen = await run(g, hurt(ivy.token, -5));
    expect(sheet(ivy.id).values['majorWound']).toBe(true);
    expect(sheet(ivy.id).conditions).toEqual(expect.arrayContaining(['prone', 'unconscious']));
    const entry = messages(seen.gm).find((m) => m.hp)!;
    await run(g, { type: 'hp.undo', messageId: entry.id });
    expect(sheet(ivy.id).conditions).toEqual([]);
    expect(sheet(ivy.id).values['majorWound']).not.toBe(true);
  });

  it('im Sterben: Konstitutionswurf am Zugende entscheidet', async () => {
    const { g, ivy, run, sheet } = await setup();
    await run(g, { type: 'combat.add', entries: [{ ...entry(ivy), initiative: 60 }] });
    await run(g, { type: 'combat.start' });
    await run(g, hurt(ivy.token, -10));
    expect(sheet(ivy.id).values['dying']).toBe(true);
    dice.push(95);
    await run(g, { type: 'combat.next' });
    expect(sheet(ivy.id).conditions).toContain('dead');
  });

  it('im Sterben, aber von Hand geheilt: kein Todeswurf', async () => {
    const { g, ivy, run, sheet } = await setup();
    await run(g, { type: 'combat.add', entries: [{ ...entry(ivy), initiative: 60 }] });
    await run(g, { type: 'combat.start' });
    await run(g, hurt(ivy.token, -10));
    await run(g, { type: 'character.update', id: ivy.id, values: { hp: 3 } });
    const seen = await run(g, { type: 'combat.next' });
    expect(messages(seen.gm).some((m) => m.i18n?.key === 'logConDying')).toBe(false);
    expect(sheet(ivy.id).values['dying']).toBe(false);
  });

  it('NSC: Meldungen liest nur die SL', async () => {
    const { g, npc, run } = await setup();
    const seen = await run(g, hurt(npc.token, -10));
    expect(messages(seen.gm).some((m) => m.i18n?.key === 'logWoundDying')).toBe(true);
    expect(JSON.stringify(seen.alex)).not.toContain('logWound');
  });
});

it('Initiative ist die Geschicklichkeit, ohne Wurf', async () => {
  const { a, g, ivy, run } = await setup();
  await run(g, { type: 'combat.start' });
  const added = await run(g, { type: 'combat.add', entries: [entry(ivy)] });
  const combat = added.gm.flatMap((m) => (m.type === 'combat' ? [m.state] : [])).at(-1);
  expect(combat).toBeDefined();
  const id = combat!.combatants[0]!.id;
  const rolled = await run(a, { type: 'combat.roll', ids: [id] });
  const after = rolled.gm.flatMap((m) => (m.type === 'combat' ? [m.state] : [])).at(-1);
  expect(after?.combatants[0]?.initiative).toBe(60);
});

describe('Manöver, Zielen, mehrere Schüsse, Deckung', () => {
  /** Kampf läuft, `first` ist am Zug. */
  async function fight(templateId = 'coc7', o: { distance?: number; npcFirst?: boolean } = {}) {
    const t = await setup(templateId, o);
    const { g, ivy, npc, run } = t;
    await run(g, {
      type: 'combat.add',
      entries: [
        { ...entry(ivy), initiative: o.npcFirst ? 10 : 60 },
        { ...entry(npc), initiative: 45 },
      ],
    });
    await run(g, { type: 'combat.start' });
    const combat = () => g.messages.flatMap((m) => (m.type === 'combat' ? [m.state] : [])).at(-1)!;
    const place = (f: { id: string }) => combat().combatants.find((c) => c.characterId === f.id)!;
    const next = async (n = 1) => {
      for (let i = 0; i < n; i++) await run(g, { type: 'combat.next' });
    };
    const maneuver = (c: Client, kind: 'prone' | 'disarm' | 'hold' | 'escape', targetId?: string) =>
      run(c, { type: 'percent.maneuver', maneuver: kind, ...(targetId ? { targetId } : {}) });
    return { ...t, combat, place, next, maneuver };
  }

  it('Umwerfen: wartet auf das Ziel, wirft es um und richtet keinen Schaden an', async () => {
    const { a, g, npc, maneuver, defend, sheet } = await fight();
    const said = last((await maneuver(a, 'prone', npc.token)).gm);
    expect(said).toMatchObject({
      i18n: { key: 'logPmProne' },
      attack: { duel: { open: true, maneuver: 'prone' } },
    });
    const done = last((await defend(g, said, 'dodge', [20, 90])).gm);
    expect(done.attack).toMatchObject({ damage: null, targets: [{ outcome: 'hit' }] });
    expect(done.attack?.targets[0]).not.toHaveProperty('armor');
    expect(sheet(npc.id).conditions).toContain('prone');
  });

  it('Umwerfen misslingt und der Gegenschlag trifft den Angreifer', async () => {
    const { a, g, npc, maneuver, defend, sheet } = await fight();
    const said = last((await maneuver(a, 'prone', npc.token)).gm);
    const done = last((await defend(g, said, 'fight', [90, 20, 2])).gm);
    expect(done.attack).toMatchObject({ damage: { total: 2 }, duel: { counter: true } });
    expect(sheet(npc.id).conditions).not.toContain('prone');
  });

  it('nur die Figur am Zug, nur gegen erreichbare und nicht zu kräftige Ziele', async () => {
    const { a, g, npc, ivy, maneuver, run, next } = await fight();
    expect(errors((await maneuver(a, 'prone')).alex)).toEqual(['percentTarget']);
    expect(errors((await maneuver(a, 'prone', ivy.token)).alex)).toEqual(['percentTarget']);
    await run(g, { type: 'character.update', id: npc.id, values: { str: 110, siz: 100 } });
    expect(errors((await maneuver(a, 'hold', npc.token)).alex)).toEqual(['percentTooStrong']);
    await next();
    expect(errors((await maneuver(a, 'prone', npc.token)).alex)).toHaveLength(1);
  });

  it('Manöver nur in Reichweite', async () => {
    const { a, npc, maneuver } = await fight('coc7', { distance: 3 });
    expect(errors((await maneuver(a, 'prone', npc.token)).alex)).toEqual(['outOfReach']);
  });

  it('Entwaffnen legt die benutzte Waffe als offene Beute auf die Karte', async () => {
    const { a, g, ivy, npc, attack, defend, maneuver, sheet, next } = await fight();
    // Der Kultist hat zuletzt geschossen: Der Revolver fällt, nicht das Messer.
    await next();
    const shot = last((await attack(g, npc.id, ivy.token, 'Revolver')).gm);
    await defend(a, shot, 'none', [90, 90]);
    await next();
    const said = last((await maneuver(a, 'disarm', npc.token)).gm);
    const seen = await defend(g, said, 'none', [20]);
    expect(last(seen.gm).attack?.duel?.dropped).toBe('Revolver');
    expect(sheet(npc.id).items.map((it) => it.name)).toEqual(['Messer']);
    const scene = seen.alex.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'scene' ? [m.item as { loot: unknown[] }] : [],
    );
    expect(scene.at(-1)?.loot).toMatchObject([
      { state: 'open', title: 'Revolver', items: [{ name: 'Revolver', qty: 1 }] },
    ]);
    expect(JSON.stringify(seen.alex)).not.toContain('wields');
  });

  it('Festhalten: Strafwürfel für den Gehaltenen, Losreißen löst den Griff', async () => {
    const { a, g, ivy, npc, attack, defend, maneuver, sheet, place, next } = await fight();
    const said = last((await maneuver(a, 'hold', npc.token)).gm);
    await defend(g, said, 'none', [20]);
    expect(place(ivy).grapples).toEqual([npc.token]);
    expect(sheet(npc.id).conditions).toContain('grappled');
    await next();
    const back = last((await attack(g, npc.id, ivy.token)).gm);
    const hit = last((await defend(a, back, 'none')).gm);
    expect(hit.roll?.expression).toBe('d100p1');
    expect(hit.attack?.duel?.reasons).toEqual(['held']);
    dice.push(90, 20);
    const failed = last((await maneuver(g, 'escape')).gm);
    expect(failed.attack).toMatchObject({ damage: null, targets: [{ outcome: 'miss' }] });
    expect(failed.attack?.duel).not.toHaveProperty('counter');
    expect(sheet(npc.id).conditions).toContain('grappled');
    dice.push(20, 90);
    await maneuver(g, 'escape');
    expect(sheet(npc.id).conditions).not.toContain('grappled');
    expect(place(ivy).grapples).toBeUndefined();
  });

  it('Delta Green: Festgehaltene greifen nicht an und werden nicht gefragt', async () => {
    const { a, g, ivy, npc, run, attack, maneuver } = await fight('deltagreen');
    await run(g, { type: 'character.update', id: ivy.id, conditions: ['grappled'] });
    expect(errors((await attack(a, ivy.id, npc.token)).alex)).toEqual(['percentHeld']);
    const hit = last((await attack(g, npc.id, ivy.token)).gm);
    expect(hit.attack?.duel).not.toHaveProperty('open');
    expect(errors((await maneuver(a, 'escape')).alex)).toEqual([]);
  });

  it('Zielen: Bonuswürfel im nächsten Zug, einmal; Schaden hebt es auf', async () => {
    const { a, g, ivy, npc, attack, defend, place, run, next } = await fight('coc7', {
      distance: 2,
    });
    const aim: ClientMessage = { type: 'combat.standard', action: 'aim' };
    await run(a, aim);
    expect(place(ivy).aim).toBe('set');
    await next(2);
    expect(place(ivy).aim).toBe('ready');
    const said = last((await attack(a, ivy.id, npc.token, 'Revolver')).gm);
    const shot = last((await defend(g, said, 'none')).gm);
    expect(shot.attack?.duel?.reasons).toContain('aimed');
    expect(place(ivy).aim).toBeUndefined();
    await run(a, aim);
    await run(g, { type: 'token.hpDelta', ids: [ivy.token], delta: -1 });
    expect(place(ivy).aim).toBeUndefined();
  });

  it('mehrere Schüsse: je ein Wurf mit Strafwürfel, Munition für alle', async () => {
    const { a, g, ivy, npc, run, attack, sheet } = await setup('coc7', { distance: 3 });
    const items = [{ ...GUN, uses: 4, usesMax: 6 }];
    await run(g, { type: 'character.update', id: ivy.id, items });
    const shots = messages(
      (await attack(a, ivy.id, npc.token, 'Revolver', { fire: 'triple' })).gm,
    ).filter((m) => m.attack);
    expect(shots.map((m) => m.attack?.duel?.fire)).toEqual([
      { mode: 'triple', rounds: 1, shot: 1, of: 3 },
      { mode: 'triple', rounds: 1, shot: 2, of: 3 },
      { mode: 'triple', rounds: 1, shot: 3, of: 3 },
    ]);
    expect(shots.every((m) => m.roll?.expression === 'd100p1')).toBe(true);
    expect(sheet(ivy.id).items[0]?.uses).toBe(1);
    const empty = await attack(a, ivy.id, npc.token, 'Revolver', { fire: 'double' });
    expect(errors(empty.alex)).toEqual(['noUses']);
    expect(messages(empty.gm)).toEqual([]);
    const wrong = await attack(a, ivy.id, npc.token, 'Revolver', { fire: 'burst' });
    expect(errors(wrong.alex)).toEqual(['percentNoFire']);
  });

  it('Dauerfeuer (Cthulhu): Die Hälfte der Kugeln trifft, Panzerung zählt je Kugel', async () => {
    const burst = {
      ...GUN,
      percent: { skill: 'handgun' as const, impale: true, fire: 'auto' as const },
    };
    const coc = await setup('coc7', { distance: 2 });
    await coc.run(coc.g, {
      type: 'character.update',
      id: coc.ivy.id,
      items: [burst],
      values: { handgun: 80 },
    });
    // Nächste Nähe: Einer 5, Zehner 5 und 6 = 55 (normal); vier von acht Kugeln treffen.
    dice.push(5, 5, 6, 1, 2, 3, 4);
    const m = last(
      (await coc.attack(coc.a, coc.ivy.id, coc.npc.token, 'Revolver', { fire: 'auto' })).gm,
    );
    expect(m.attack).toMatchObject({
      damage: { total: 10 },
      targets: [{ outcome: 'hit', armor: 8 }],
      duel: { fire: { mode: 'auto', rounds: 8, hits: 4 } },
    });
  });

  it('Feuerstoß (Delta Green) würfelt Tödlichkeit und kostet Munition', async () => {
    const dg = await setup('deltagreen', { distance: 2 });
    const rifle = {
      ...weapon('Gewehr', '1d12', 'Schusswaffe · 100 m · Feuerstoß'),
      uses: 30,
      usesMax: 30,
    };
    await dg.run(dg.g, {
      type: 'character.update',
      id: dg.ivy.id,
      items: [rifle],
      values: { firearms: 60 },
    });
    dice.push(41, 8);
    const hit = last(
      (await dg.attack(dg.a, dg.ivy.id, dg.npc.token, 'Gewehr', { fire: 'longBurst' })).gm,
    );
    expect(hit.attack?.duel?.lethality).toEqual({ rating: 10, roll: 8, kill: true });
    expect(dg.sheet(dg.ivy.id).items[0]?.uses).toBe(25);
  });

  it('In Deckung werfen: Strafwürfel für jeden Schützen, kein Angriff im nächsten Zug', async () => {
    const { a, g, ivy, npc, attack, defend, place, next } = await fight('coc7', {
      distance: 2,
      npcFirst: true,
    });
    const said = last((await attack(g, npc.id, ivy.token, 'Revolver')).gm);
    expect(said.attack?.duel).toMatchObject({ open: true, melee: false });
    expect(errors((await defend(a, said, 'dodge')).alex)).toEqual(['forbidden']);
    const shot = last((await defend(a, said, 'dive', [20])).gm);
    expect(shot.attack?.duel).toMatchObject({
      reasons: ['dive'],
      defense: { choice: 'dive', level: 2 },
    });
    expect(place(ivy).dive).toBe('ok');
    // Zweiter Schuss: Die Deckung gilt weiter, gefragt wird nicht noch einmal.
    const second = last((await attack(g, npc.id, ivy.token, 'Revolver')).gm);
    expect(second.attack?.duel).toMatchObject({ reasons: ['dive'] });
    expect(second.attack?.duel).not.toHaveProperty('open');
    await next();
    expect(errors((await attack(a, ivy.id, npc.token, 'Revolver')).alex)).toEqual(['percentDove']);
    await next(2);
    expect(errors((await attack(a, ivy.id, npc.token, 'Revolver')).alex)).toEqual([]);
  });

  it('wer aus dem Verborgenen festhält, bleibt beim Losreißen geheim', async () => {
    const { a, g, ivy, npc, run, maneuver, defend, next, sheet } = await fight('coc7', {
      npcFirst: true,
    });
    const said = last((await maneuver(g, 'hold', ivy.token)).gm);
    await defend(a, said, 'none', [20]);
    await run(g, { type: 'token.update', id: npc.token, hidden: true });
    await next();
    dice.push(20, 90);
    const seen = await maneuver(a, 'escape');
    expect(last(seen.alex).attack).toMatchObject({ targets: [], duel: { melee: false } });
    expect(JSON.stringify(seen.alex)).not.toContain(npc.token);
    expect(sheet(ivy.id).conditions).not.toContain('grappled');
  });

  it('die letzte Wurfwaffe fliegt noch, zwei Schüsse fragen nur einmal nach Deckung', async () => {
    const { a, g, ivy, npc, run, attack, defend, sheet, place } = await fight('coc7', {
      distance: 2,
      npcFirst: true,
    });
    const flask = weapon('Phiole', '1d6', 'Wurf · 10 m');
    await run(g, { type: 'character.update', id: npc.id, items: [flask, GUN] });
    const thrown = last((await attack(g, npc.id, ivy.token, 'Phiole')).gm);
    const second = last((await attack(g, npc.id, ivy.token, 'Revolver')).gm);
    expect(sheet(npc.id).items[0]?.qty).toBe(0);
    const first = await defend(a, thrown, 'dive', [20]);
    expect(errors(first.alex)).toEqual([]);
    expect(last(first.gm).roll).not.toBeNull();
    const shot = last((await defend(a, second, 'dive')).gm);
    expect(shot.attack?.duel).toMatchObject({ reasons: ['dive'] });
    expect(shot.attack?.duel).not.toHaveProperty('defense');
    expect(place(ivy).dive).toBe('ok');
  });

  it('Spieler erfahren die Salvengröße der SL nicht', async () => {
    const { g, ivy, npc, run, attack } = await setup('coc7', { distance: 2 });
    const smg = { ...GUN, percent: { skill: 'handgun' as const, fire: 'auto' as const } };
    await run(g, { type: 'character.update', id: npc.id, items: [smg], values: { handgun: 70 } });
    const seen = await attack(g, npc.id, ivy.token, 'Revolver', { fire: 'auto' });
    expect(last(seen.gm).attack?.duel?.fire?.rounds).toBe(7);
    expect(last(seen.alex).attack?.duel?.fire).not.toHaveProperty('rounds');
  });

  it('geteilter Bogen: Die anderen behalten ihre Waffe, Notizen der SL bleiben geheim', async () => {
    const { a, g, npc, run, maneuver, defend, sheet } = await fight();
    const knife = { ...KNIFE, note: 'Nahkampf – gehört dem Bürgermeister' };
    await run(g, { type: 'character.update', id: npc.id, items: [knife] });
    const sceneId = g.state.adventure.activeSceneId!;
    // Zweiter Kultist mit demselben Bogen.
    const placed = await run(g, {
      type: 'token.create',
      sceneId,
      name: 'Kultist 2',
      assetId: null,
      color: '#aa3333',
      x: 100,
      y: 100,
      size: 1,
      hidden: false,
      ownerPlayerId: null,
    });
    const twin = placed.gm.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'token' ? [m.item as Token] : [],
    )[0]!;
    await run(g, { type: 'token.update', id: twin.id, characterId: npc.id });
    const said = last((await maneuver(a, 'disarm', npc.token)).gm);
    const seen = await defend(g, said, 'none', [20]);
    expect(last(seen.gm).attack?.duel?.dropped).toBe('Messer');
    expect(sheet(npc.id).items).toHaveLength(1);
    expect(JSON.stringify(seen.alex)).not.toContain('Bürgermeister');
  });
});

describe('Echte Würfel', () => {
  type Ask = Extract<ServerMessage, { type: 'dice.ask' }>;
  const asks = (list: ServerMessage[]) =>
    list.flatMap((m): Ask[] => (m.type === 'dice.ask' ? [m] : []));
  const own = async (templateId = 'coc7', o: { distance?: number } = {}) => {
    const t = await setup(templateId, o);
    await t.run(t.g, { type: 'rights.update', rights: { ownDice: true } });
    return t;
  };

  type Setup = Awaited<ReturnType<typeof setup>>;
  const start = async (run: Setup['run'], g: Client, who: Setup['ivy'][]) => {
    const { gm } = await run(g, { type: 'combat.add', entries: who.map(entry) });
    const ids = gm.flatMap((m) => (m.type === 'combat' ? m.state.combatants.map((c) => c.id) : []));
    for (const [i, id] of ids.entries())
      await run(g, { type: 'combat.update', id, initiative: 60 - i });
    await run(g, { type: 'combat.start' });
  };

  it('Angriff: Augen beim Ansagen, bis zur Abwehr kennt sie niemand', async () => {
    const { a, g, ivy, npc, attack, defend } = await own();
    const asked = await attack(a, ivy.id, npc.token);
    expect(asks(asked.alex)[0]!.parts).toEqual([
      { part: 'attack', expression: 'd100' },
      { part: 'damage', expression: expect.stringMatching(/^1d4/) },
    ]);
    expect(messages(asked.gm)).toEqual([]);
    const since = g.messages.length;
    const said = last((await attack(a, ivy.id, npc.token, 'Messer', { hand: [23, 3] })).gm);
    expect(said).toMatchObject({ roll: null, attack: { duel: { open: true } } });
    expect(JSON.stringify(g.messages.slice(since))).not.toMatch(/"hand"|"value":23/);
    const done = last((await defend(g, said, 'dodge', [90])).gm);
    expect(done).toMatchObject({
      roll: { total: 23, hand: true },
      attack: { damage: { total: 3 } },
    });
    const left = srv.db.prepare('SELECT hand FROM messages WHERE id = ?').get(said.id);
    expect(left).toMatchObject({ hand: null });
  });

  it('Abwehr: fragt mit Schaden, ohne den Wurf des Angreifers zu verraten', async () => {
    const { a, g, ivy, npc, attack, run } = await own();
    const said = last((await attack(g, npc.id, ivy.token)).gm);
    const fight: ClientMessage = { type: 'percent.defend', messageId: said.id, choice: 'fight' };
    const asked = await run(a, fight);
    expect(asks(asked.alex)[0]).toMatchObject({
      name: 'Ivy',
      parts: [{ part: 'roll', expression: 'd100' }, { part: 'damage' }],
    });
    // Noch offen, nichts gewürfelt.
    expect([messages(asked.gm), messages(asked.alex)]).toEqual([[], []]);
    dice.push(90);
    const done = last((await run(a, { ...fight, hand: [40, 2] })).gm);
    expect(done).toMatchObject({
      roll: { total: 90 },
      attack: { damage: { total: 2 }, duel: { counter: true, defense: { roll: { hand: true } } } },
    });
    expect(done.roll!.hand).toBeUndefined();
  });

  it('In Deckung geworfen: Der W100 bleibt, den Strafwürfel wirft der Server', async () => {
    const { a, g, ivy, npc, attack, defend, run } = await own('coc7', { distance: 4 });
    await start(run, g, [ivy, npc]);
    const said = last((await attack(a, ivy.id, npc.token, 'Revolver', { hand: [34, 6] })).gm);
    // Sprung 10 (gelungen), Zehner des Strafwürfels 8.
    const done = last((await defend(g, said, 'dive', [10, 8])).gm);
    expect(done.roll).toMatchObject({ total: 84, hand: true });
  });

  it('Delta Green: Tödlichkeit und Ansage ohne Augen', async () => {
    const { a, g, ivy, npc, attack, defend } = await own('deltagreen');
    const said = last((await attack(a, ivy.id, npc.token, 'Messer', { hand: 'server' })).gm);
    const done = last((await defend(g, said, 'none', [20, 3])).gm);
    expect(done.roll!.total).toBe(20);
    expect(done.roll!.hand).toBeUndefined();
  });

  it('Manöver: Die Frage verrät nicht, dass das Ziel größer ist', async () => {
    const { a, g, ivy, npc, run, defend } = await own();
    await run(g, { type: 'character.update', id: npc.id, values: { str: 80, siz: 80 } });
    await start(run, g, [ivy]);
    const shove: ClientMessage = {
      type: 'percent.maneuver',
      maneuver: 'prone',
      targetId: npc.token,
    };
    expect(asks((await run(a, shove)).alex)[0]!.parts).toEqual([
      { part: 'attack', expression: 'd100' },
    ]);
    const said = last((await run(a, { ...shove, hand: [34] })).gm);
    // Den Strafwürfel für die Statur wirft der Server.
    const done = last((await defend(g, said, 'none', [8])).gm);
    expect(done.roll).toMatchObject({ total: 84, hand: true });
  });

  it('Stabilität: Wurf und beide Verluste zusammen, einer zählt', async () => {
    const { a, g, ivy, run, sheet } = await own();
    await run(g, { type: 'character.update', id: ivy.id, values: { san: 50 } });
    const request = async () =>
      last(
        (
          await run(g, {
            type: 'check.request',
            field: 'san',
            characterIds: [ivy.id],
            sanity: { success: '1d2', fail: '1d6+1' },
          })
        ).gm,
      ).id;
    const roll = (messageId: string, hand?: number[]): ClientMessage => ({
      type: 'check.roll',
      messageId,
      characterIds: [ivy.id],
      ...(hand ? { hand } : {}),
    });
    const first = await request();
    const asked = asks((await run(a, roll(first))).alex)[0]!;
    expect(asked.parts.map((p) => p.part)).toEqual(['roll', 'lossPass', 'lossFail', 'grasp']);
    expect(sheet(ivy.id).values['san']).toBe(50);
    await run(a, roll(first, [80, 2, 3]));
    expect(sheet(ivy.id).values['san']).toBe(46);
    // Der Wurf gelingt: Der hohe Verlust und die Intelligenzprobe daneben zählen nicht.
    await run(a, roll(await request(), [12, 2, 6, 90]));
    expect(sheet(ivy.id).values['san']).toBe(44);
  });
});
