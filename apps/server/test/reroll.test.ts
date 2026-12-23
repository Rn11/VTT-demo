import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Character, ClientMessage, Message, ServerMessage, Token } from '@vtt/shared';
import { getAdventure, getOne, toCharacter, toToken } from '../src/repo';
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

/** Ada (Spieler Alex) mit Marke neben einem Ork (RK 15); Bea schaut zu. */
async function setup(templateId = 'dnd5e', key = 'inspiration') {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const sceneId = g.state.adventure.activeSceneId!;
  const run = async (c: Client, msg: ClientMessage) => {
    const since = c.messages.length;
    c.send(msg);
    return c.settle(since, 0);
  };
  await run(g, { type: 'fog.update', sceneId, enabled: false });
  await run(g, { type: 'scene.update', id: sceneId, darkness: 0 });
  const alexId = a.state.me.playerId!;
  const make = async (name: string, ownerPlayerId: string | null, x: number) => {
    const made = await run(g, { type: 'character.create', name, templateId, ownerPlayerId });
    const sheet = made.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'character' && (m.item as Character).name === name
        ? [m.item as Character]
        : [],
    )[0]!.id;
    const placed = await run(g, {
      type: 'token.create',
      sceneId,
      name,
      assetId: null,
      color: '#aa3333',
      x,
      y: 100,
      size: 1,
      hidden: false,
      ownerPlayerId,
    });
    const token = placed.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'token' && (m.item as Token).name === name
        ? [m.item as Token]
        : [],
    )[0]!.id;
    await run(g, { type: 'token.update', id: token, characterId: sheet });
    await run(g, { type: 'character.update', id: sheet, values: { hp: 20, hpMax: 20, ac: 15 } });
    return { sheet, token };
  };
  const ada = await make('Ada', alexId, 100);
  const orc = await make('Ork', null, 170);
  const grant = (on = true) =>
    run(g, { type: 'character.update', id: ada.sheet, values: { [key]: on } });
  await grant();
  const token = (id: string) => getOne(srv.db, 'tokens', toToken, id, adv.id)!;
  const sheet = () => getOne(srv.db, 'characters', toCharacter, ada.sheet, adv.id)!;
  const combat = () => getAdventure(srv.db, adv.id)!.combat;
  const spend = (m: Message, c = a) =>
    run(c, { type: 'luck.spend', messageId: m.id, characterId: ada.sheet });
  /** Angriff mit festen Würfeln. */
  const attack = async (rolls: number[], extra: Partial<{ hidden: boolean }> = {}) => {
    dice.push(...rolls);
    const seen = await run(a, {
      type: 'dice.roll',
      expression: 'd20+5',
      label: 'Schwert',
      as: ada.sheet,
      attack: { targetIds: [orc.token], damage: '1d8+3' },
      ...extra,
    });
    return messages(seen)
      .filter((m) => m.attack)
      .at(-1)!;
  };
  return { g, a, b, adv, ada, orc, run, make, grant, token, sheet, combat, spend, attack };
}

describe('Marken vergeben', () => {
  it('nur die SL vergibt, Spieler dürfen nur ablegen; das Protokoll meldet es', async () => {
    const { a, b, ada, run, grant, sheet } = await setup();
    await run(a, { type: 'character.update', id: ada.sheet, values: { inspiration: false } });
    expect(sheet().values['inspiration']).toBe(false);
    await run(a, { type: 'character.update', id: ada.sheet, values: { inspiration: true, xp: 5 } });
    expect(sheet().values).toMatchObject({ inspiration: false, xp: 5 });
    const since = b.messages.length;
    await grant();
    const seen = messages(await b.settle(since, 0));
    expect(seen.map((m) => m.i18n?.key)).toEqual(['logInspirationGiven']);
  });
});

describe('Angriff neu würfeln', () => {
  it('Fehlschlag wird Treffer mit Schaden, die Marke ist weg', async () => {
    const { a, attack, spend, sheet } = await setup();
    const miss = await attack([4]);
    expect(miss.attack).toMatchObject({ damage: null, targets: [{ outcome: 'miss' }] });
    expect(miss.reroll).toHaveLength(1);
    dice.push(16, 6);
    const hit = messages(await spend(miss)).at(-1)!;
    expect(hit.id).toBe(miss.id);
    expect(hit.roll).toMatchObject({ total: 21, luck: 'inspiration' });
    expect(hit.attack).toMatchObject({ damage: { total: 9 }, targets: [{ outcome: 'hit' }] });
    // RK bleibt SL-Wissen, die Merkdaten bleiben auf dem Server.
    expect(hit.attack!.targets[0]!.ac).toBeNull();
    expect(JSON.stringify(a.messages)).not.toContain('autoCrit');
    expect(hit.reroll).toBeUndefined();
    expect(sheet().values['inspiration']).toBe(false);
    expect(errors(await spend(miss))).toEqual(['rerollGone']);
  });

  it('besserer Wurf wird kritisch; schlechterer ändert nichts, kostet aber die Marke', async () => {
    const { attack, spend, grant, sheet } = await setup();
    const hit = await attack([12, 4]);
    expect(hit.attack!.damage!.total).toBe(7);
    dice.push(20, 5, 6);
    const crit = messages(await spend(hit)).at(-1)!;
    expect(crit.attack).toMatchObject({ crit: true, damage: { total: 14 } });
    await grant();
    const again = await attack([12, 4]);
    dice.push(2);
    const same = messages(await spend(again)).at(-1)!;
    expect(same.attack).toMatchObject({ crit: false, damage: { total: 7 } });
    expect(sheet().values['inspiration']).toBe(false);
  });

  it('Glücksmarke (Shadowdark): das neue Ergebnis gilt auch, wenn es daneben geht', async () => {
    const { attack, spend, sheet } = await setup('shadowdark', 'luck');
    const hit = await attack([12, 4]);
    dice.push(3);
    const miss = messages(await spend(hit)).at(-1)!;
    expect(miss.attack).toMatchObject({ damage: null, targets: [{ outcome: 'miss' }] });
    expect(sheet().values['luck']).toBe(false);
  });

  it('nur der letzte eigene Wurf, nur mit Marke, nur der Besitzer', async () => {
    const { b, g, attack, spend, grant } = await setup();
    const first = await attack([4]);
    const second = await attack([4]);
    expect(errors(await spend(first))).toEqual(['rerollGone']);
    expect(errors(await spend(second, b))).toEqual(['forbidden']);
    await grant(false);
    expect(errors(await spend(second))).toEqual(['luckNone']);
    const third = await attack([4]);
    expect(third.reroll).toBeUndefined();
    await grant();
    dice.push(18, 1);
    expect(errors(await spend(second, g))).toEqual([]);
  });

  it('Zusatzwirkung folgt, wenn erst der neue Wurf trifft', async () => {
    const { a, ada, orc, run, spend } = await setup();
    dice.push(4);
    const seen = await run(a, {
      type: 'dice.roll',
      expression: 'd20+5',
      label: 'Biss',
      as: ada.sheet,
      attack: {
        targetIds: [orc.token],
        damage: '1d4',
        onHit: { ability: 'con', dc: 12, half: false, condition: 'poisoned' },
      },
    });
    const miss = messages(seen).at(-1)!;
    dice.push(18, 2);
    const after = messages(await spend(miss));
    expect(after.find((m) => m.save)?.save).toMatchObject({
      dc: 12,
      targets: [{ tokenId: orc.token, outcome: 'pending' }],
    });
  });

  it('angewendeter Angriffsschaden muss erst zurückgenommen werden', async () => {
    const { g, orc, attack, run, spend } = await setup('shadowdark', 'luck');
    const hit = await attack([12, 4]);
    const log = messages(
      await run(g, { type: 'token.hpDelta', ids: [orc.token], delta: -7, source: hit.id }),
    ).find((m) => m.hp)!;
    expect(errors(await spend(hit))).toEqual(['rerollDamage']);
    await run(g, { type: 'hp.undo', messageId: log.id });
    dice.push(3);
    expect(errors(await spend(hit))).toEqual([]);
  });

  it('verdeckter Wurf der SL lässt das Angebot am älteren Wurf stehen', async () => {
    const { a, g, ada, run, spend, attack } = await setup();
    const older = await attack([4]);
    const since = a.messages.length;
    await run(g, { type: 'dice.roll', expression: 'd20', as: ada.sheet, hidden: true });
    expect(messages(await a.settle(since, 0))).toEqual([]);
    expect(errors(await spend(older))).toEqual([]);
  });

  it('verdeckter Wurf der SL: der Spieler kann nicht daran drehen', async () => {
    const { a, g, ada, run, spend } = await setup();
    const seen = await run(g, {
      type: 'dice.roll',
      expression: 'd20',
      as: ada.sheet,
      hidden: true,
    });
    const m = messages(seen).at(-1)!;
    expect(errors(await spend(m, a))).toEqual(['notFound']);
  });
});

describe('Proben und Rettungen neu würfeln', () => {
  it('Probe wird neu bewertet; verdeckte Proben bleiben ohne Angebot', async () => {
    const { a, g, ada, run, spend } = await setup();
    const ask = async (blind: boolean) =>
      messages(
        await run(g, {
          type: 'check.request',
          field: 'perception',
          characterIds: [ada.sheet],
          dc: 12,
          ...(blind ? { blind } : {}),
        }),
      ).at(-1)!;
    const blind = await ask(true);
    const hush = await run(a, {
      type: 'check.roll',
      messageId: blind.id,
      characterIds: [ada.sheet],
    });
    expect(messages(hush).at(-1)!.reroll).toBeUndefined();

    const m = await ask(false);
    dice.push(5);
    const fail = messages(
      await run(a, { type: 'check.roll', messageId: m.id, characterIds: [ada.sheet] }),
    ).at(-1)!;
    expect(fail).toMatchObject({ reroll: [ada.sheet], check: { targets: [{ outcome: 'fail' }] } });
    dice.push(17);
    const ok = messages(await spend(fail)).at(-1)!;
    expect(ok.check!.targets[0]).toMatchObject({ outcome: 'success', roll: { total: 17 } });
    expect(ok.reroll).toBeUndefined();
  });

  it('gelungene Rettung nimmt den Zustand zurück, auch im laufenden Kampf', async () => {
    const { a, g, ada, orc, run, spend, sheet, combat } = await setup();
    const entry = (name: string, tokenId: string) => ({
      name,
      tokenId,
      characterId: null,
      hidden: false,
      initiative: 10,
    });
    await run(g, {
      type: 'combat.add',
      entries: [entry('Ada', ada.token), entry('Ork', orc.token)],
    });
    await run(g, { type: 'combat.start' });
    const cast = messages(
      await run(g, {
        type: 'spell.cast',
        label: 'Person festhalten',
        as: orc.token,
        ability: 'wis',
        dc: 13,
        half: false,
        condition: 'paralyzed',
        rounds: 10,
        repeat: true,
        targetIds: [ada.token],
      }),
    ).find((m) => m.save)!;
    const before = combat();
    dice.push(3);
    const fail = messages(
      await run(a, { type: 'save.roll', messageId: cast.id, tokenIds: [ada.token] }),
    ).find((m) => m.save)!;
    expect(sheet().conditions).toContain('paralyzed');
    expect(combat()).not.toEqual(before);
    dice.push(19);
    const saved = messages(await spend(fail)).at(-1)!;
    expect(saved.save!.targets[0]).toMatchObject({ outcome: 'success' });
    expect(sheet().conditions).not.toContain('paralyzed');
    expect(combat()).toEqual(before);
    expect(sheet().values['inspiration']).toBe(false);
  });

  it('Zustand war schon da: nur der Kampfstand geht zurück', async () => {
    const { a, g, ada, orc, run, spend, sheet, combat } = await setup();
    await run(g, { type: 'character.update', id: ada.sheet, conditions: ['frightened'] });
    await run(g, {
      type: 'combat.add',
      entries: [
        { name: 'Ada', tokenId: ada.token, characterId: null, hidden: false, initiative: 10 },
      ],
    });
    await run(g, { type: 'combat.start' });
    const cast = messages(
      await run(g, {
        type: 'spell.cast',
        label: 'Furcht',
        as: orc.token,
        ability: 'wis',
        dc: 13,
        half: false,
        condition: 'frightened',
        rounds: 10,
        targetIds: [ada.token],
      }),
    ).find((m) => m.save)!;
    const before = combat();
    dice.push(3);
    await run(a, { type: 'save.roll', messageId: cast.id, tokenIds: [ada.token] });
    dice.push(19);
    expect(errors(await spend(cast))).toEqual([]);
    expect(combat()).toEqual(before);
    expect(sheet().conditions).toContain('frightened');
  });

  it('von der SL schon angewendeter Schaden muss erst zurückgenommen werden', async () => {
    const { a, g, ada, orc, run, spend, sheet } = await setup();
    const cast = messages(
      await run(g, {
        type: 'spell.cast',
        label: 'Feuerball',
        as: orc.token,
        ability: 'dex',
        dc: 13,
        half: true,
        damage: '2d6',
        targetIds: [ada.token],
      }),
    ).find((m) => m.save)!;
    dice.push(3);
    await run(a, { type: 'save.roll', messageId: cast.id, tokenIds: [ada.token] });
    const hit = messages(
      await run(g, { type: 'token.hpDelta', ids: [ada.token], delta: -8, source: cast.id }),
    ).find((m) => m.hp)!;
    expect(errors(await spend(cast))).toEqual(['rerollDamage']);
    expect(sheet().values['inspiration']).toBe(true);
    await run(g, { type: 'hp.undo', messageId: hit.id });
    dice.push(19);
    expect(errors(await spend(cast))).toEqual([]);
    expect(sheet().values).toMatchObject({ hp: 20, inspiration: false });
  });

  it('Zauberfläche: abgezogener Schaden wird auf den halben berichtigt', async () => {
    const { a, ada, orc, g, run, spend, sheet, adv } = await setup();
    const cast = messages(
      await run(g, {
        type: 'spell.cast',
        label: 'Mondstrahl',
        as: orc.token,
        ability: 'con',
        dc: 13,
        half: true,
        damage: '10',
        targetIds: [ada.token],
      }),
    ).find((m) => m.save)!;
    // Wie bei Zauberflächen: der Server zieht den Schaden selbst ab.
    srv.db
      .prepare("UPDATE messages SET save = json_set(save, '$.auto', json('true')) WHERE id = ?")
      .run(cast.id);
    dice.push(3);
    await run(a, { type: 'save.roll', messageId: cast.id, tokenIds: [ada.token] });
    expect(sheet().values['hp']).toBe(10);
    dice.push(19);
    expect(errors(await spend(cast))).toEqual([]);
    expect(sheet().values).toMatchObject({ hp: 15, inspiration: false });
    expect(getOne(srv.db, 'tokens', toToken, ada.token, adv.id)!.hp).toBe(15);
  });
});

const lastOffer = (list: ServerMessage[]): Message => messages(list).findLast((m) => m.reroll)!;
const logKeys = (list: ServerMessage[]) => messages(list).map((m) => m.i18n?.key);

describe('Todesrettung neu würfeln', () => {
  async function dying() {
    const t = await setup();
    await t.run(t.g, { type: 'token.hpDelta', ids: [t.ada.token], delta: -20 });
    const save = (...rolls: number[]) => {
      dice.push(...rolls);
      return t.run(t.a, { type: 'death.save', as: t.ada.sheet });
    };
    return { ...t, save };
  }

  it('Misserfolg wird Erfolg, die Marke ist weg', async () => {
    const t = await dying();
    const failed = lastOffer(await t.save(5));
    expect(t.sheet().values).toMatchObject({ deathFail: 1 });
    dice.push(12);
    const [next] = messages(await t.spend(failed));
    expect(next).toMatchObject({ id: failed.id, i18n: { key: 'death_success' } });
    expect(next!.reroll).toBeUndefined();
    expect(t.sheet().values).toMatchObject({ deathFail: 0, deathSuccess: 1, inspiration: false });
  });

  it('dritter Misserfolg: natürliche 20 holt vom Tod zurück', async () => {
    const t = await dying();
    await t.save(5);
    await t.save(5);
    const failed = lastOffer(await t.save(5));
    expect(t.sheet().conditions).toContain('dead');
    dice.push(20);
    await t.spend(failed);
    expect(t.token(t.ada.token)).toMatchObject({ hp: 1, conditions: [] });
    expect(t.sheet().values).toMatchObject({ deathFail: 0, deathSuccess: 0 });
  });

  it('ein altes Angebot greift nicht in ein späteres Sterben ein', async () => {
    const t = await dying();
    const failed = lastOffer(await t.save(5));
    const hp = (delta: number) => t.run(t.g, { type: 'token.hpDelta', ids: [t.ada.token], delta });
    await hp(5);
    await hp(-5);
    await hp(-1);
    expect(t.sheet().values).toMatchObject({ deathFail: 1 });
    expect(errors(await t.spend(failed))).toEqual(['rerollGone']);
  });

  it('Erfolg ohne Angebot; nach neuem Schaden gilt das Angebot nicht mehr', async () => {
    const t = await dying();
    expect(lastOffer(await t.save(15))).toBeUndefined();
    const failed = lastOffer(await t.save(5));
    await t.run(t.g, { type: 'token.hpDelta', ids: [t.ada.token], delta: -1 });
    expect(errors(await t.spend(failed))).toEqual(['rerollGone']);
    expect(t.sheet().values).toMatchObject({ deathFail: 2, inspiration: true });
  });
});

describe('Konzentration neu würfeln', () => {
  /** Ada segnet sich selbst und wird dann getroffen. */
  async function blessed() {
    const t = await setup();
    const bless = () =>
      t.run(t.a, {
        type: 'spell.buff',
        label: 'Segnen',
        as: t.ada.sheet,
        buff: 'bless',
        targetIds: [t.ada.token],
      });
    await bless();
    expect(t.sheet().conditions).toContain('concentrating');
    dice.push(2, 1);
    await t.run(t.g, { type: 'token.hpDelta', ids: [t.ada.token], delta: -4 });
    expect(t.sheet().conditions).not.toContain('concentrating');
    expect(t.token(t.ada.token).buffs ?? []).toEqual([]);
    return { ...t, bless, failed: lastOffer(t.a.messages) };
  }

  it('gelingt der neue Wurf, hält der Zauber samt Wirkung; der Schaden bleibt', async () => {
    const t = await blessed();
    expect(t.failed.i18n?.key).toBe('logConcSaveFail');
    dice.push(18);
    expect(logKeys(await t.spend(t.failed))).toEqual(['logConcSaveOk', 'logConcHeld']);
    expect(t.sheet().conditions).toContain('concentrating');
    expect(t.sheet().values).toMatchObject({ hp: 16, inspiration: false });
    expect(t.token(t.ada.token).buffs).toMatchObject([{ key: 'bless' }]);
    // Zurückgenommener Schaden lässt den gehaltenen Zauber stehen.
    const hit = messages(t.g.messages).findLast((m) => m.hp)!;
    await t.run(t.g, { type: 'hp.undo', messageId: hit.id });
    expect(t.sheet().values['hp']).toBe(20);
    expect(t.sheet().conditions).toContain('concentrating');
    expect(t.token(t.ada.token).buffs).toMatchObject([{ key: 'bless' }]);
  });

  it('reicht es wieder nicht, bleibt der Zauber beendet', async () => {
    const t = await blessed();
    dice.push(3);
    expect(logKeys(await t.spend(t.failed))).toEqual(['logConcSaveFail']);
    expect(t.sheet().conditions).not.toContain('concentrating');
    expect(t.sheet().values['inspiration']).toBe(false);
  });

  it('nach einer Rast oder vergangener Zeit kommt der Zauber nicht zurück', async () => {
    const t = await blessed();
    await t.run(t.g, { type: 'time.advance', seconds: 60 });
    expect(errors(await t.spend(t.failed))).toEqual(['rerollGone']);
    expect(t.sheet().conditions).not.toContain('concentrating');
  });

  it('seither neu konzentriert: zu spät, die Marke bleibt', async () => {
    const t = await blessed();
    await t.bless();
    expect(errors(await t.spend(t.failed))).toEqual(['rerollGone']);
    expect(t.sheet().values['inspiration']).toBe(true);
  });
});

describe('Initiative neu würfeln', () => {
  async function rolled() {
    const t = await setup();
    const entry = (name: string, tokenId: string, characterId: string | null) => ({
      name,
      tokenId,
      characterId,
      hidden: false,
    });
    await t.run(t.g, {
      type: 'combat.add',
      entries: [
        entry('Ada', t.ada.token, t.ada.sheet),
        { ...entry('Ork', t.orc.token, null), initiative: 12 },
      ],
    });
    const id = t.combat().combatants.find((c) => c.name === 'Ada')!.id;
    dice.push(5);
    const offer = lastOffer(await t.run(t.a, { type: 'combat.roll', ids: [id] }));
    const order = () => t.combat().combatants.map((c) => [c.name, c.initiative]);
    return { ...t, id, offer, order };
  }

  it('vor dem Kampf: neuer Wert, neue Reihenfolge', async () => {
    const t = await rolled();
    expect(t.order()).toEqual([
      ['Ork', 12],
      ['Ada', 5],
    ]);
    dice.push(17);
    await t.spend(t.offer);
    expect(t.order()).toEqual([
      ['Ada', 17],
      ['Ork', 12],
    ]);
  });

  it('mit Kampfbeginn verfällt das Angebot, von Hand geänderte Werte bleiben', async () => {
    const t = await rolled();
    await t.run(t.g, { type: 'combat.update', id: t.id, initiative: 9 });
    expect(errors(await t.spend(t.offer))).toEqual(['rerollGone']);
    const since = t.a.messages.length;
    await t.run(t.g, { type: 'combat.start' });
    const seen = messages(await t.a.settle(since, 0)).find((m) => m.id === t.offer.id)!;
    expect(seen.reroll).toBeUndefined();
    expect(errors(await t.spend(t.offer))).toEqual(['rerollGone']);
    expect(t.sheet().values['inspiration']).toBe(true);
  });
});

describe('Bardische Inspiration', () => {
  /** Bea spielt eine Bardin der 5. Stufe mit zwei Nutzungen; Ada hat keine Inspiration. */
  async function withBard() {
    const t = await setup();
    await t.grant(false);
    const bard = await t.make('Lia', t.b.state.me.playerId!, 200);
    const item = {
      kind: 'ability' as const,
      name: 'Bardische Inspiration (W8)',
      qty: 1,
      note: '',
      roll: '1d8',
      uses: 2,
      usesMax: 2,
    };
    await t.run(t.g, {
      type: 'character.update',
      id: bard.sheet,
      values: { class: 'Bardin 5' },
      items: [item],
    });
    const give = (c = t.b, targetId = t.ada.sheet) =>
      t.run(c, { type: 'bardic.give', as: bard.sheet, targetId });
    const uses = () =>
      getOne(srv.db, 'characters', toCharacter, bard.sheet, t.adv.id)!.items[0]!.uses;
    const add = (m: Message) =>
      t.run(t.a, { type: 'luck.spend', messageId: m.id, characterId: t.ada.sheet, bardic: true });
    return { ...t, bard, give, uses, add };
  }

  it('geben kostet eine Nutzung; der Würfel macht aus dem Fehlschlag einen Treffer', async () => {
    const t = await withBard();
    expect(logKeys(await t.give())).toEqual(['logBardicGiven']);
    expect(t.uses()).toBe(1);
    expect(t.sheet().values).toMatchObject({ bardicDie: 8 });
    expect(errors(await t.give())).toEqual(['bardicHeld']);
    const miss = await t.attack([8]);
    expect(miss.attack!.targets[0]!.outcome).toBe('miss');
    expect(errors(await t.spend(miss))).toEqual(['luckNone']);
    dice.push(3, 4);
    const hit = messages(await t.add(miss)).at(-1)!;
    expect(hit.roll).toMatchObject({ total: 16, luck: 'bardic' });
    expect(hit.attack).toMatchObject({ damage: { total: 7 }, targets: [{ outcome: 'hit' }] });
    expect(t.sheet().values).toMatchObject({ bardicDie: 0 });
  });

  it('gilt nicht für einen Wurf, der schon gefallen ist', async () => {
    const t = await withBard();
    await t.grant();
    const miss = await t.attack([4]);
    await t.give();
    expect(errors(await t.add(miss))).toEqual(['rerollLate']);
    expect(t.sheet().values).toMatchObject({ bardicDie: 8, inspiration: true });
    dice.push(16, 6);
    expect(messages(await t.spend(miss)).at(-1)!.attack!.targets[0]!.outcome).toBe('hit');
  });

  it('nur eigene Barden, nur an andere der Gruppe, nur in Reichweite, nur mit Nutzung', async () => {
    const t = await withBard();
    expect(errors(await t.give(t.a))).toEqual(['notFound']);
    expect(errors(await t.give(t.b, t.bard.sheet))).toEqual(['bardicTarget']);
    expect(errors(await t.give(t.b, t.orc.sheet))).toEqual(['bardicTarget']);
    expect(
      errors(await t.run(t.a, { type: 'bardic.give', as: t.ada.sheet, targetId: t.bard.sheet })),
    ).toEqual(['bardicNoBard']);
    await t.run(t.g, { type: 'token.move', id: t.ada.token, x: 100, y: 1900 });
    expect(errors(await t.give())).toEqual(['bardicRange']);
    await t.run(t.g, { type: 'token.move', id: t.ada.token, x: 100, y: 100 });
    // Spieler geben sich den Würfel nicht selbst.
    await t.run(t.a, { type: 'character.update', id: t.ada.sheet, values: { bardicDie: 12 } });
    expect(t.sheet().values['bardicDie'] ?? 0).toBe(0);
    await t.give();
    await t.run(t.a, { type: 'character.update', id: t.ada.sheet, values: { bardicDie: 0 } });
    await t.give();
    await t.run(t.a, { type: 'character.update', id: t.ada.sheet, values: { bardicDie: 0 } });
    expect(t.uses()).toBe(0);
    expect(errors(await t.give())).toEqual(['noUses']);
  });

  it('kostet im Kampf die Bonusaktion und verfällt nach 10 Minuten', async () => {
    const t = await withBard();
    await t.run(t.g, {
      type: 'combat.add',
      entries: [
        {
          name: 'Lia',
          tokenId: t.bard.token,
          characterId: t.bard.sheet,
          hidden: false,
          initiative: 20,
        },
      ],
    });
    await t.run(t.g, { type: 'combat.start' });
    await t.give();
    expect(t.combat().combatants[0]!.bonus).toBeTruthy();
    await t.run(t.a, { type: 'character.update', id: t.ada.sheet, values: { bardicDie: 0 } });
    expect(errors(await t.give())).toEqual(['bonusSpent']);
    expect(t.uses()).toBe(1);
    await t.run(t.g, { type: 'combat.end' });
    await t.give();
    await t.run(t.g, { type: 'time.advance', seconds: 300 });
    expect(t.sheet().values).toMatchObject({ bardicDie: 8, bardicLeft: 300 });
    await t.run(t.g, { type: 'time.advance', seconds: 300 });
    expect(t.sheet().values).toMatchObject({ bardicDie: 0 });
  });

  it('zählt auch bei der Todesrettung', async () => {
    const t = await withBard();
    await t.give();
    await t.run(t.g, { type: 'token.hpDelta', ids: [t.ada.token], delta: -20 });
    dice.push(7);
    const failed = lastOffer(await t.run(t.a, { type: 'death.save', as: t.ada.sheet }));
    dice.push(3);
    await t.add(failed);
    expect(t.sheet().values).toMatchObject({ deathFail: 0, deathSuccess: 1 });
  });
});
