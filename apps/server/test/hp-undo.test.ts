import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_TRAP,
  newRegionInput,
  type Character,
  type ClientMessage,
  type Message,
  type ServerMessage,
  type Token,
} from '@vtt/shared';
import { getAdventure, getOne, toCharacter, toScene, toToken } from '../src/repo';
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

const tokOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? m.item : null;
const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? m.item : null;
const hpMsgs = (list: ServerMessage[]): Message[] =>
  list.flatMap((m) => (m.type === 'message' && m.item.hp ? [m.item] : []));
const errors = (list: ServerMessage[]) => list.flatMap((m) => (m.type === 'error' ? [m.code] : []));

/** Ada (20 TP, Spieler Alex) und ein Ork ohne Bogen (15 TP). */
async function setup(values: Record<string, number | string> = {}) {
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
  const makeToken = async (name: string, ownerPlayerId: string | null) =>
    (
      await run(g, {
        type: 'token.create',
        sceneId,
        name,
        assetId: null,
        color: '#aa3333',
        x: 100,
        y: 100,
        size: 1,
        hidden: false,
        ownerPlayerId,
      })
    )
      .map(tokOf)
      .find((t) => t?.name === name)!.id;
  const alexId = a.state.me.playerId!;
  const ada = (
    await run(g, {
      type: 'character.create',
      name: 'Ada',
      templateId: 'dnd5e',
      ownerPlayerId: alexId,
    })
  )
    .map(charOf)
    .find((c) => c?.name === 'Ada')!.id;
  await run(g, { type: 'character.update', id: ada, values: { hp: 20, hpMax: 20, ...values } });
  const adaTok = await makeToken('Ada', alexId);
  await run(g, { type: 'token.update', id: adaTok, characterId: ada });
  const orc = await makeToken('Ork', null);
  await run(g, { type: 'token.update', id: orc, hp: 15, hpMax: 15 });
  const token = (id: string) => getOne(srv.db, 'tokens', toToken, id, adv.id)!;
  const sheet = () => getOne(srv.db, 'characters', toCharacter, ada, adv.id)!;
  /** Schaden/Heilung anwenden, Protokolleintrag zurück. */
  const hit = async (id: string, delta: number, c = g) =>
    hpMsgs(await run(c, { type: 'token.hpDelta', ids: [id], delta }))[0]!;
  const undo = (m: Message, c = g) => run(c, { type: 'hp.undo', messageId: m.id });
  return { g, a, b, adv, ada, adaTok, orc, sceneId, run, token, sheet, hit, undo, makeToken };
}

describe('Schaden zurücknehmen', () => {
  it('stellt TP wieder her, ohne späteren Schaden zu verlieren', async () => {
    const { g, orc, token, hit, undo } = await setup();
    const first = await hit(orc, -5);
    expect(first.hp).toEqual({
      targets: [{ tokenId: orc, name: 'Ork', delta: -5 }],
      undo: true,
    });
    await hit(orc, -4);
    const seen = await undo(first);
    expect(token(orc).hp).toBe(11);
    const done = hpMsgs(seen)[0]!.hp!;
    expect(done.undone).toBe(true);
    expect(done.undo).toBeUndefined();
    // Kein Heileffekt beim Zurücknehmen.
    const upsert = seen.find((m) => tokOf(m)?.id === orc);
    expect(upsert).toMatchObject({ quiet: true });
    expect(errors(await undo(first))).toEqual(['nothingToUndo']);
    expect(g.messages.some((m) => JSON.stringify(m).includes('hp_undo'))).toBe(false);
  });

  it('Heilung zurück; temporäre TP kommen wieder', async () => {
    const { ada, adaTok, sheet, token, hit, undo, run, g } = await setup();
    await run(g, { type: 'character.update', id: ada, values: { hpTemp: 5 } });
    const m = await hit(adaTok, -8);
    expect(token(adaTok)).toMatchObject({ hp: 17, hpTemp: null });
    await undo(m);
    expect(token(adaTok)).toMatchObject({ hp: 20, hpTemp: 5 });
    expect(sheet().values).toMatchObject({ hp: 20, hpTemp: 5 });
    await run(g, { type: 'character.update', id: ada, values: { hp: 10 } });
    const heal = await hit(adaTok, 50);
    expect(heal.hp!.targets[0]!.delta).toBe(10);
    await undo(heal);
    expect(sheet().values['hp']).toBe(10);
  });

  it('Todesrettung und Zustände wie vorher, auch in anderer Reihenfolge', async () => {
    const { adaTok, sheet, token, hit, undo } = await setup();
    const down = await hit(adaTok, -25);
    expect(sheet().conditions).toContain('unconscious');
    const again = await hit(adaTok, -3);
    expect(sheet().values['deathFail']).toBe(1);
    await undo(again);
    expect(sheet().values['deathFail']).toBe(0);
    expect(sheet().conditions).toContain('unconscious');
    await hit(adaTok, -3);
    await undo(down);
    expect(sheet().values).toMatchObject({ hp: 20, deathFail: 0 });
    expect(sheet().conditions).not.toContain('unconscious');
    expect(token(adaTok).conditions).toEqual([]);
  });

  it('Misserfolge späterer Treffer bleiben, nur der eigene geht zurück', async () => {
    const { adaTok, sheet, hit, undo } = await setup({ hp: 1 });
    await hit(adaTok, -1);
    const first = await hit(adaTok, -2);
    await hit(adaTok, -2);
    await hit(adaTok, -2);
    expect(sheet().conditions).toContain('dead');
    await undo(first);
    expect(sheet().values['deathFail']).toBe(2);
    expect(sheet().conditions).toEqual(['unconscious']);
  });

  it('seither gestorben: der zurückgenommene Treffer holt die Figur zurück', async () => {
    const { g, ada, adaTok, token, sheet, run, hit, undo } = await setup();
    const m = await hit(adaTok, -20);
    await run(g, { type: 'character.update', id: ada, values: { deathFail: 3 } });
    await run(g, { type: 'character.update', id: ada, conditions: ['unconscious', 'dead'] });
    await undo(m);
    expect(sheet().values).toMatchObject({ hp: 20, deathFail: 0 });
    expect(token(adaTok).conditions).toEqual([]);
  });

  it('später platzierte Figur desselben Bogens zieht mit', async () => {
    const { g, ada, adaTok, token, run, hit, undo, makeToken } = await setup();
    const m = await hit(adaTok, -8);
    const other = await makeToken('Ada 2', null);
    await run(g, { type: 'token.update', id: other, characterId: ada });
    expect(token(other).hp).toBe(12);
    await undo(m);
    expect(token(other).hp).toBe(20);
  });

  it('sofort tot durch massiven Schaden: lebt danach wieder', async () => {
    const { adaTok, sheet, hit, undo } = await setup();
    const m = await hit(adaTok, -60);
    expect(sheet().conditions).toContain('dead');
    await undo(m);
    expect(sheet().conditions).toEqual([]);
    expect(sheet().values['hp']).toBe(20);
  });

  it('gebrochene Konzentration kommt mit Zustand am Ziel und Kampfeffekt zurück', async () => {
    const { g, adv, ada, adaTok, orc, sheet, token, run, hit, undo } = await setup();
    await run(g, {
      type: 'combat.add',
      entries: [{ name: 'Ork', tokenId: orc, characterId: null, hidden: false, initiative: 5 }],
    });
    await run(g, { type: 'combat.start' });
    const cast = async (label: string) => {
      const list = await run(g, {
        type: 'spell.cast',
        label,
        as: ada,
        targetIds: [orc],
        ability: 'wis',
        dc: 40,
        half: false,
        condition: 'paralyzed',
        rounds: 10,
        concentration: true,
      });
      const m = list.find((x) => x.type === 'message' && x.item.save);
      if (m?.type !== 'message') throw new Error('kein Zauber');
      await run(g, { type: 'save.roll', messageId: m.item.id, tokenIds: [orc] });
    };
    const state = () => getAdventure(srv.db, adv.id)!;
    await cast('Person festhalten');
    const before = { combat: state().combat, conditions: token(orc).conditions };
    expect(before.conditions).toEqual(['paralyzed']);

    const down = await hit(adaTok, -20);
    expect(token(orc).conditions).toEqual([]);
    await undo(down);
    expect(token(orc).conditions).toEqual(before.conditions);
    expect(state().combat).toEqual(before.combat);
    expect(sheet().conditions).toEqual(['concentrating']);

    // Seither neu konzentriert: der alte Zauber bleibt vorbei.
    const second = await hit(adaTok, -20);
    await hit(adaTok, 5);
    await run(g, {
      type: 'spell.cast',
      label: 'Segnen',
      as: ada,
      targetIds: [orc],
      ability: 'wis',
      dc: 1,
      half: false,
      concentration: true,
    });
    await undo(second);
    expect(sheet().values['hp']).toBe(20);
    expect(token(orc).conditions).toEqual([]);
    expect(sheet().conditions).toEqual(['concentrating']);
  });

  it('gefallene Tiergestalt kommt zurück; nach neuer Gestalt geht es nicht mehr', async () => {
    const { g, ada, adaTok, sheet, token, run, hit, undo } = await setup({ class: 'Druide 4' });
    const form = { type: 'form.take', characterId: ada, entryId: 'srd-m-wolf', mode: 'polymorph' };
    await run(g, form as ClientMessage);
    const wolf = { sheet: sheet(), hp: token(adaTok).hp! };
    const fall = await hit(adaTok, -(wolf.hp + 4));
    expect(sheet().form).toBeUndefined();
    expect(sheet().values['hp']).toBe(16);
    await undo(fall);
    expect(sheet()).toEqual(wolf.sheet);
    expect(token(adaTok).hp).toBe(wolf.hp);

    const again = await hit(adaTok, -(wolf.hp + 4));
    await run(g, form as ClientMessage);
    expect(errors(await undo(again))).toEqual(['hpUndoStale']);
    expect(sheet().form?.name).toBe('Wolf');
  });

  it('gelöschte Figur meldet, dass es nicht mehr geht', async () => {
    const { g, orc, run, hit, undo } = await setup();
    const m = await hit(orc, -5);
    await run(g, { type: 'token.delete', id: orc });
    expect(errors(await undo(m))).toEqual(['hpUndoStale']);
  });

  it('verschwundene Beschwörung steht wieder da', async () => {
    const { g, orc, token, hit, undo } = await setup();
    srv.db
      .prepare('UPDATE tokens SET summon = ? WHERE id = ?')
      .run(JSON.stringify({ key: 'familiar', caster: null, rounds: null }), orc);
    const m = await hit(orc, -15);
    expect(token(orc)).toBeNull();
    await undo(m);
    expect(token(orc)).toMatchObject({ hp: 15, name: 'Ork' });
    expect(g.messages.map(tokOf).filter(Boolean).at(-1)!.id).toBe(orc);
  });

  it('Spieler lesen nur Figuren mit sichtbaren TP und nehmen nur eigene Einträge zurück', async () => {
    const { g, a, b, adaTok, orc, sheet, run, hit, undo } = await setup();
    const gmHit = await hit(adaTok, -4);
    await hit(orc, -3);
    await Promise.all([a, b].map((c) => c.settle(0, 0)));
    expect(hpMsgs(a.messages).map((m) => m.hp)).toEqual([
      { targets: [{ tokenId: adaTok, name: 'Ada', delta: -4 }] },
    ]);
    expect(hpMsgs(b.messages)).toEqual([]);
    expect(errors(await undo(gmHit, a))).toEqual(['notFound']);
    expect(sheet().values['hp']).toBe(16);

    const own = await hit(adaTok, -2, a);
    expect(own.hp!.undo).toBe(true);
    expect(errors(await undo(own, b))).toEqual(['notFound']);
    await undo(own, a);
    expect(sheet().values['hp']).toBe(16);

    // TP des Orks freigegeben: jetzt lesen es alle.
    await run(g, { type: 'token.update', id: orc, hpVisible: true });
    await hit(orc, -1);
    await b.settle(0, 0);
    expect(hpMsgs(b.messages).map((m) => m.hp!.targets[0]!.name)).toEqual(['Ork']);
  });

  it('Falle zieht auf Wunsch selbst ab, zurücknehmbar', async () => {
    const { g, orc, sceneId, adv, token, run, undo } = await setup();
    const region = {
      ...newRegionInput([200, 0, 300, 0, 300, 200, 200, 200], 'Grube'),
      effect: 'trap' as const,
      trap: { ...DEFAULT_TRAP, dc: 40, damage: '6', once: false, auto: true },
    };
    await run(g, { type: 'region.save', sceneId, region });
    expect(getOne(srv.db, 'scenes', toScene, sceneId, adv.id)!.regions[0]!.trap!.auto).toBe(true);
    const seen = await run(g, { type: 'token.move', id: orc, x: 250, y: 100 });
    expect(token(orc)).toMatchObject({ hp: 9, x: 250 });
    const [entry] = hpMsgs(seen);
    expect(entry!.hp!.targets[0]!.delta).toBe(-6);
    await undo(entry!);
    expect(token(orc)).toMatchObject({ hp: 15, x: 250 });
  });
});

describe('Von Hand eingetippte LP', () => {
  it('stehen im Protokoll und lassen sich zurücknehmen, späterer Schaden bleibt', async () => {
    const { g, b, orc, run, token, hit, undo } = await setup();
    const since = b.messages.length;
    const [m] = hpMsgs(await run(g, { type: 'token.update', id: orc, hp: 9, hpMax: 15 }));
    expect(m!.hp).toEqual({
      targets: [{ tokenId: orc, name: 'Ork', delta: -6 }],
      typed: true,
      undo: true,
    });
    expect(hpMsgs(await b.settle(since))).toEqual([]);
    await hit(orc, -2);
    await undo(m!);
    expect(token(orc).hp).toBe(13);
  });

  it('mehrere Schritte hintereinander sind ein Eintrag', async () => {
    const { g, a, ada, orc, run, token, sheet, undo } = await setup();
    const first = hpMsgs(await run(g, { type: 'token.update', id: orc, hp: 14 }))[0]!;
    const next = hpMsgs(await run(g, { type: 'token.update', id: orc, hp: 13 }))[0]!;
    expect(next.id).toBe(first.id);
    expect(next.hp!.targets[0]!.delta).toBe(-2);
    // Bogen: andere Figur, andere Hand.
    const own = hpMsgs(await run(a, { type: 'character.update', id: ada, values: { hp: 18 } }))[0]!;
    expect(own.id).not.toBe(first.id);
    const more = hpMsgs(
      await run(a, { type: 'character.update', id: ada, values: { hp: '15' } }),
    )[0]!;
    expect(more).toMatchObject({ id: own.id, hp: { undo: true, targets: [{ delta: -5 }] } });
    await undo(next);
    expect(token(orc).hp).toBe(15);
    expect(errors(await undo(more, a))).toEqual([]);
    expect(sheet().values['hp']).toBe(20);
  });

  it('fasst nicht zusammen, wenn dazwischen etwas zurückging', async () => {
    const { g, orc, run, token, hit, undo } = await setup();
    const a = await hit(orc, -5);
    const b = hpMsgs(await run(g, { type: 'token.update', id: orc, hp: 9 }))[0]!;
    await undo(a);
    expect(token(orc).hp).toBe(14);
    const c = hpMsgs(await run(g, { type: 'token.update', id: orc, hp: 13 }))[0]!;
    expect(c.id).not.toBe(b.id);
    await undo(c);
    await undo(b);
    expect(token(orc).hp).toBe(15);
  });

  it('Verstecktes bleibt verborgen: neuer Eintrag nach dem Verstecken, Name der Figur nur für die SL', async () => {
    const { g, a, b, orc, ada, adaTok, run } = await setup();
    await run(g, { type: 'token.update', id: orc, hpVisible: true });
    await run(g, { type: 'token.update', id: orc, hp: 12 });
    await run(g, { type: 'token.update', id: orc, hidden: true });
    const since = b.messages.length;
    await run(g, { type: 'token.update', id: orc, hp: 7 });
    expect(hpMsgs(await b.settle(since))).toEqual([]);
    await run(g, { type: 'token.update', id: adaTok, hidden: true, name: 'Verräterin' });
    const m = hpMsgs(await run(a, { type: 'character.update', id: ada, values: { hp: 9 } }))[0]!;
    expect(m.hp!.targets).toEqual([{ tokenId: ada, name: 'Ada', delta: -11 }]);
  });

  it('Bogen ohne Figur; erste Werte und Umverknüpfen bleiben ohne Eintrag', async () => {
    const { g, a, b, orc, ada, adaTok, run, sheet, undo, makeToken } = await setup();
    await run(g, { type: 'token.delete', id: adaTok });
    const m = hpMsgs(await run(a, { type: 'character.update', id: ada, values: { hp: 4 } }))[0]!;
    expect(m.hp!.targets).toEqual([{ tokenId: ada, name: 'Ada', delta: -16 }]);
    expect(hpMsgs(b.messages)).toEqual([]);
    await undo(m, a);
    expect(sheet().values['hp']).toBe(20);
    const fresh = await makeToken('Neu', null);
    expect(hpMsgs(await run(g, { type: 'token.update', id: fresh, hp: 7 }))).toEqual([]);
    expect(
      hpMsgs(await run(g, { type: 'token.update', id: orc, characterId: ada, hp: 3 })),
    ).toEqual([]);
  });

  it('nimmt eine dabei beendete Konzentration mit zurück', async () => {
    const { g, adaTok, ada, run, sheet, undo } = await setup();
    await run(g, { type: 'token.update', id: adaTok, conditions: ['concentrating'] });
    const m = hpMsgs(await run(g, { type: 'character.update', id: ada, values: { hp: 0 } }))[0]!;
    expect(sheet().conditions).not.toContain('concentrating');
    await undo(m);
    expect(sheet().values['hp']).toBe(20);
    expect(sheet().conditions).toContain('concentrating');
  });
});
