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
const keys = (list: ServerMessage[]) => messages(list).flatMap((m) => m.i18n?.key ?? []);
const errors = (list: ServerMessage[]) => list.flatMap((m) => (m.type === 'error' ? [m.code] : []));
const made = <T>(list: ServerMessage[], kind: string): T =>
  list.flatMap((m) => (m.type === 'upsert' && m.kind === kind ? [m.item as T] : []))[0]!;

/** Doc (Alex) hilft Vic (Bea); dazu ein Kultist der SL. */
async function setup(
  templateId: string,
  doc: Character['values'],
  vic: Character['values'],
  items: object[] = [],
) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const run = async (c: Client, msg: object) => {
    const since = c.messages.length;
    c.send(msg as ClientMessage);
    return c.settle(since, 0);
  };
  const make = async (name: string, ownerPlayerId: string | null, values: object, more = {}) => {
    const { id } = made<Character>(
      await run(g, { type: 'character.create', name, templateId, ownerPlayerId }),
      'character',
    );
    await run(g, { type: 'character.update', id, values, ...more });
    return id;
  };
  const docId = await make('Doc', a.state.me.playerId!, doc, items.length ? { items } : {});
  const vicId = await make('Vic', b.state.me.playerId!, vic);
  const npc = await make('Kultist', null, vic);
  const sheet = (id = vicId) => getOne(srv.db, 'characters', toCharacter, id, adv.id)!;
  const treat = (kind: string, thrown: number[], c = a, targetId = vicId, as = docId) => {
    dice.length = 0;
    dice.push(...thrown);
    return run(c, { type: 'aid.treat', as, targetId, kind });
  };
  const place = async () => {
    const { id: sceneId } = made<{ id: string }>(
      await run(g, { type: 'scene.create', name: 'Keller' }),
      'scene',
    );
    await run(g, { type: 'scene.activate', id: sceneId });
    await run(g, { type: 'fog.update', sceneId, enabled: false });
    const put = async (characterId: string, x: number, ownerPlayerId: string) => {
      const { id } = made<Token>(
        await run(g, {
          type: 'token.create',
          sceneId,
          name: 'F',
          assetId: null,
          color: '#aa3333',
          size: 1,
          hidden: false,
          x,
          y: 35,
          ownerPlayerId,
        }),
        'token',
      );
      await run(g, { type: 'token.update', id, characterId });
      return id;
    };
    return {
      docToken: await put(docId, 35, a.state.me.playerId!),
      vicToken: await put(vicId, 35 + 70 * 5, b.state.me.playerId!),
    };
  };
  return { g, a, b, docId, vicId, npc, run, sheet, treat, place };
}

const DYING = { hp: 0, hpMax: 10, con: 50, majorWound: true, dying: true };

describe('Call of Cthulhu', () => {
  it('Erste Hilfe hält Sterbende am Leben, danach weckt Medizin; neuer Schaden beginnt von vorn', async () => {
    const { a, b, treat, sheet } = await setup(
      'coc7',
      { firstAid: 50, otherSkills: 'Medizin 60 %' },
      DYING,
    );
    expect(errors(await treat('medicine', []))).toEqual(['aidFirst']);
    const since = b.messages.length;
    expect(keys(await treat('firstAid', [40]))).toContain('logAidSteady');
    expect(messages(b.messages.slice(since))[0]?.check).toMatchObject({
      aid: 'Vic',
      treat: 'firstAid',
      targets: [{ outcome: 'success', target: 50 }],
    });
    expect(sheet().values).toMatchObject({ dying: false, steady: true, hp: 0 });
    expect(errors(await treat('firstAid', []))).toEqual(['aidDone']);
    // W100, 1W3.
    await treat('medicine', [60, 3]);
    expect(sheet().values).toMatchObject({ steady: false, hp: 3 });
    expect(sheet().conditions).not.toContain('unconscious');
    expect(errors(await treat('medicine', []))).toEqual(['aidDone']);
    expect(a.messages.length).toBeGreaterThan(0);
  });

  it('misslungen: Forcieren holt die Hilfe nach, ein zweiter Versuch geht nicht', async () => {
    const { a, docId, run, treat, sheet } = await setup(
      'coc7',
      { firstAid: 50, luck: 0 },
      { hp: 4, hpMax: 10 },
    );
    const sent = messages(await treat('firstAid', [80])).at(-1)!;
    expect(sheet().values['hp']).toBe(4);
    expect(errors(await treat('firstAid', []))).toEqual(['aidDone']);
    dice.push(20);
    await run(a, { type: 'percent.push', messageId: sent.id, characterId: docId });
    expect(sheet().values['hp']).toBe(5);
    expect(sheet(docId).values['tick_firstAid']).toBe(true);
  });

  it('Medizin am Stabilen misslungen: ein neuer Versuch bleibt möglich', async () => {
    const { docId, treat, sheet } = await setup(
      'coc7',
      { firstAid: 50, otherSkills: 'Medizin 60 %' },
      DYING,
    );
    await treat('firstAid', [40]);
    await treat('medicine', [90]);
    expect(errors(await treat('medicine', [30, 2]))).toEqual([]);
    expect(sheet().values).toMatchObject({ steady: false, hp: 2 });
    // Medizin ist eine Textzeile: Der Haken steht dort.
    expect(sheet(docId).values['otherSkills']).toBe('Medizin 60 % ✓');
  });

  it('neue Wunde: Der alte Wurf lässt sich nicht mehr forcieren', async () => {
    const { a, g, docId, run, treat, place, sheet } = await setup(
      'coc7',
      { firstAid: 50 },
      { hp: 6, hpMax: 10 },
    );
    const { vicToken } = await place();
    const sent = messages(await treat('firstAid', [80], g)).at(-1)!;
    await run(g, { type: 'token.hpDelta', ids: [vicToken], delta: -1 });
    dice.push(20);
    const pushed = await run(a, {
      type: 'percent.push',
      messageId: sent.id,
      characterId: docId,
    });
    expect(errors(pushed)).toEqual(['percentGone']);
    expect(sheet().values['hp']).toBe(5);
  });

  it('Glück auf einen schon gelungenen Wurf heilt nicht doppelt', async () => {
    const { a, docId, run, treat, sheet } = await setup(
      'coc7',
      { firstAid: 50, luck: 60 },
      { hp: 4, hpMax: 10 },
    );
    const sent = messages(await treat('firstAid', [40]))[0]!;
    await run(a, { type: 'percent.luck', messageId: sent.id, characterId: docId, level: 'hard' });
    expect(sheet(docId).values['luck']).toBe(45);
    expect(sheet().values['hp']).toBe(5);
  });

  it('die SL nimmt die Heilung zurück, danach geht es noch einmal', async () => {
    const { g, run, treat, sheet } = await setup('coc7', { firstAid: 50 }, { hp: 4, hpMax: 10 });
    const entry = messages(await treat('firstAid', [40])).find((m) => m.hp)!;
    await run(g, { type: 'hp.undo', messageId: entry.id });
    expect(sheet().values['hp']).toBe(4);
    await treat('firstAid', [40]);
    expect(sheet().values['hp']).toBe(5);
  });

  it('stabil und wieder getroffen: liegt wieder im Sterben', async () => {
    const { g, run, treat, sheet, place } = await setup('coc7', { firstAid: 50 }, DYING);
    const { vicToken } = await place();
    await treat('firstAid', [40], g);
    expect(sheet().values['steady']).toBe(true);
    await run(g, { type: 'token.hpDelta', ids: [vicToken], delta: -2 });
    expect(sheet().values).toMatchObject({ steady: false, dying: true });
  });

  it('Spieler helfen nur nebeneinander, nur mit eigenem Bogen und nie Figuren der SL', async () => {
    const { a, b, g, run, npc, treat, place, sheet } = await setup('coc7', { firstAid: 50 }, DYING);
    const { docToken } = await place();
    expect(errors(await treat('firstAid', []))).toEqual(['aidTooFar']);
    await run(g, { type: 'token.move', id: docToken, x: 35 + 70 * 4, y: 35 });
    await treat('firstAid', [40]);
    expect(sheet().values['steady']).toBe(true);
    expect(errors(await treat('firstAid', [], a, npc))).toEqual(['notFound']);
    expect(errors(await treat('firstAid', [], b))).toEqual(['forbidden']);
    const since = a.messages.length;
    await treat('firstAid', [40], g, npc);
    expect(sheet(npc).values['steady']).toBe(true);
    expect(messages(a.messages.slice(since))).toEqual([]);
  });

  it('Medizin nicht im Kampf', async () => {
    const { g, docId, run, treat } = await setup('coc7', {}, { hp: 4, hpMax: 10 });
    await run(g, {
      type: 'combat.add',
      entries: [{ name: 'Doc', tokenId: null, characterId: docId, hidden: false, initiative: 50 }],
    });
    await run(g, { type: 'combat.start' });
    expect(errors(await treat('medicine', []))).toEqual(['aidCombat']);
  });
});

describe('Delta Green', () => {
  it('kritisch doppelt, Patzer schadet, Medizin einmal je Woche', async () => {
    const { g, run, treat, sheet } = await setup(
      'deltagreen',
      { firstAid: 50, otherSkills: 'Medizin 60 %' },
      { hp: 5, hpMax: 14, con: 10 },
    );
    await treat('firstAid', [33, 2]);
    expect(sheet().values['hp']).toBe(9);
    expect(errors(await treat('firstAid', []))).toEqual(['aidDone']);
    await treat('medicine', [77, 4]);
    expect(sheet().values['hp']).toBe(5);
    expect(errors(await treat('medicine', []))).toEqual(['aidWeek']);
    await run(g, { type: 'time.advance', seconds: 7 * 24 * 3600 });
    await treat('medicine', [40, 4]);
    expect(sheet().values['hp']).toBe(9);
  });

  it('Gewöhnung: drei Verluste durch Gewalt, danach gelingt der Wurf immer', async () => {
    const { g, b, vicId, run, sheet } = await setup(
      'deltagreen',
      {},
      { san: 60, bp: 40, pow: 12, cha: 12, bonds: 'Anna: 10' },
    );
    const lose = async (thrown: number[]) => {
      const sent = messages(
        await run(g, {
          type: 'check.request',
          field: 'san',
          characterIds: [vicId],
          sanity: { success: '0', fail: '2' },
          stress: 'violence',
        }),
      ).at(-1)!;
      dice.push(...thrown);
      return run(b, { type: 'check.roll', messageId: sent.id, characterIds: [vicId] });
    };
    await lose([90]);
    await lose([90]);
    expect(sheet().values).toMatchObject({ adaptViolence: 2, san: 56 });
    expect(keys(await lose([90, 4]))).toEqual(['logAdapted_violence']);
    expect(sheet().values).toMatchObject({ adaptViolence: 3, san: 54, cha: 8, bonds: 'Anna: 6' });
    const done = messages(await lose([90]))[0]!;
    expect(done.check?.targets[0]).toMatchObject({
      outcome: 'success',
      sanity: { loss: 0, adapted: true },
    });
  });
});

describe('D&D 5e', () => {
  const vic = { hp: 0, hpMax: 10, deathSuccess: 1, deathFail: 2 };

  it('Heilkunde gegen SG 10 stabilisiert', async () => {
    const { treat, sheet } = await setup('dnd5e', {}, vic);
    await treat('stabilize', [5]);
    expect(sheet().values).toMatchObject({ deathSuccess: 1, deathFail: 2 });
    await treat('stabilize', [15]);
    expect(sheet().values).toMatchObject({ deathSuccess: 3, deathFail: 0, hp: 0 });
    expect(errors(await treat('stabilize', []))).toEqual(['aidNone']);
  });

  it('Inspiration auf die misslungene Probe', async () => {
    const { a, docId, run, treat, sheet } = await setup('dnd5e', { inspiration: true }, vic);
    const sent = messages(await treat('stabilize', [5]))[0]!;
    dice.push(16);
    await run(a, { type: 'luck.spend', messageId: sent.id, characterId: docId });
    expect(sheet().values['deathSuccess']).toBe(3);
  });

  it('Heilerausrüstung ohne Probe, kostet eine Anwendung', async () => {
    const kit = {
      kind: 'item',
      name: 'Heilerausrüstung',
      qty: 1,
      note: '',
      roll: '',
      uses: 1,
      usesMax: 10,
    };
    const { g, vicId, docId, run, treat, sheet } = await setup('dnd5e', {}, vic, [kit]);
    expect(keys(await treat('kit', []))).toEqual(['logAidKit']);
    expect(sheet().values['deathSuccess']).toBe(3);
    expect(sheet(docId).items[0]?.uses).toBe(0);
    await run(g, { type: 'character.update', id: vicId, values: vic });
    expect(errors(await treat('kit', []))).toEqual(['aidNoKit']);
  });
});

describe('Wahnsinn behandeln (Call of Cthulhu)', () => {
  const mad = { san: 40, int: 50, madness: 'indefinite' };

  it('Realitätsprüfung: klar sehen bis zum nächsten Verlust, sonst Anfall', async () => {
    const { a, b, vicId, run, sheet } = await setup('coc7', {}, mad);
    const reality = (c: Client) => run(c, { type: 'madness.reality', characterId: vicId });
    expect(errors(await reality(a))).toEqual(['notFound']);
    // Wurf, Anfall, Dauer.
    dice.push(90, 1, 4);
    expect(keys(await reality(b))).toEqual(['logReality', 'logRealityLost', 'logBoutLater']);
    expect(sheet().values).toMatchObject({ san: 39, lucid: false });
    dice.push(10);
    expect(keys(await reality(b))).toContain('logRealityClear');
    expect(sheet().values['lucid']).toBe(true);
    expect(errors(await reality(b))).toEqual(['realityNone']);
  });

  it('Pflege: Stabilität kommt zurück, der Wurf danach heilt; nur die SL', async () => {
    const { g, b, vicId, run, sheet } = await setup('coc7', {}, mad);
    const care = (c: Client, place: string, extra = {}) =>
      run(c, { type: 'madness.care', characterId: vicId, place, ...extra });
    expect(errors(await care(b, 'private'))).toEqual(['forbidden']);
    expect(errors(await care(g, 'analysis'))).toEqual(['careNone']);
    dice.push(70);
    await care(g, 'asylum');
    expect(sheet().values).toMatchObject({ san: 40, madness: 'indefinite' });
    dice.push(70, 2, 42);
    expect(keys(await care(g, 'private'))).toEqual([
      'logCare',
      'logCareSan',
      'logCareCure',
      'logMadOver',
    ]);
    expect(sheet().values).toMatchObject({ san: 42, madness: '' });
    expect(errors(await care(g, 'private'))).toEqual(['careNone']);
    dice.push(97, 6);
    await care(g, 'analysis', { skill: 60 });
    expect(sheet().values['san']).toBe(36);
  });
});
