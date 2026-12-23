import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Character, ClientMessage, Message, ServerMessage } from '@vtt/shared';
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

/** Ivy (Spieler Alex) und ein NSC; Bea schaut zu. */
async function setup(templateId: string, values: Character['values']) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const run = async (c: Client, msg: ClientMessage) => {
    const since = c.messages.length;
    c.send(msg);
    return c.settle(since, 0);
  };
  const make = async (name: string, ownerPlayerId: string | null) => {
    const made = await run(g, { type: 'character.create', name, templateId, ownerPlayerId });
    const { id } = made.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'character' ? [m.item as Character] : [],
    )[0]!;
    await run(g, { type: 'character.update', id, values });
    return id;
  };
  const ivy = await make('Ivy', a.state.me.playerId!);
  const npc = await make('Kultist', null);
  const sheet = (id = ivy) => getOne(srv.db, 'characters', toCharacter, id, adv.id)!.values;
  /** Stabilitätswurf mit festem Verlust; `thrown`: W100, danach was der Server folgen lässt. */
  const lose = async (loss: string, thrown: number[], extra: object = {}, c = a, id = ivy) => {
    const sent = messages(
      await run(g, {
        type: 'check.request',
        field: 'san',
        characterIds: [id],
        sanity: { success: loss, fail: loss },
        ...extra,
      }),
    ).at(-1)!;
    dice.push(...thrown);
    const from = [g, a, b].map((x) => x.messages.length);
    await run(c, { type: 'check.roll', messageId: sent.id, characterIds: [id] });
    const [gmSaw, alexSaw, beaSaw] = [g, a, b].map((x, i) => x.messages.slice(from[i]));
    return { id: sent.id, gmSaw: gmSaw!, alexSaw: alexSaw!, beaSaw: beaSaw! };
  };
  return { g, a, b, ivy, npc, run, sheet, lose };
}

describe('Wahnsinn nach Stabilitätsverlust (Call of Cthulhu)', () => {
  it('Intelligenzprobe gelingt: vorübergehend wahnsinnig mit Anfall, läuft mit der Spielzeit ab', async () => {
    const { g, run, sheet, lose } = await setup('coc7', { san: 60, int: 70 });
    // W100 Stabilität, W100 Intelligenz, Stunden, Anfall (1 = Filmriss), Dauer.
    const seen = await lose('6', [90, 30, 5, 1, 4]);
    expect(keys(seen.beaSaw)).toEqual(['logMadGrasp', 'logMadTemporary', 'logBoutLater']);
    expect(sheet()).toMatchObject({ san: 54, madness: 'temporary', madLeft: 5 * 3600 });
    await run(g, { type: 'time.advance', seconds: 3600 });
    expect(sheet()).toMatchObject({ madness: 'temporary', madLeft: 4 * 3600 });
    const over = await run(g, { type: 'time.advance', seconds: 4 * 3600 });
    expect(keys(over)).toContain('logMadOver');
    expect(sheet()).toMatchObject({ madness: '', madLeft: 0 });
  });

  it('Intelligenzprobe misslingt: verdrängt', async () => {
    const { sheet, lose } = await setup('coc7', { san: 60, int: 40 });
    const seen = await lose('6', [90, 80]);
    expect(keys(seen.alexSaw)).toEqual(['logMadGrasp', 'logMadRepressed']);
    expect(sheet()['madness']).toBeUndefined();
  });

  it('ein Fünftel an einem Tag: unbestimmte Zeit; der neue Tag rechnet neu', async () => {
    const { g, run, sheet, lose } = await setup('coc7', { san: 50, int: 1 });
    await lose('4', [90]);
    await run(g, { type: 'time.advance', seconds: 24 * 3600 });
    expect(sheet()['sanDayLoss']).toBe(0);
    await lose('4', [90]);
    expect(sheet()['madness']).toBeUndefined();
    // Bleibende Folge, Anfall, Dauer.
    const seen = await lose('6', [90, 2, 3, 6]);
    expect(keys(seen.alexSaw)).toEqual(['logMadIndefinite', 'logMindTrait', 'logBoutLater']);
    expect(sheet()).toMatchObject({ madness: 'indefinite', mindTraits: 'water' });
    // Unbestimmte Zeit endet nicht mit der Uhr, nur durch die SL.
    await run(g, { type: 'time.advance', seconds: 30 * 24 * 3600 });
    expect(sheet()['madness']).toBe('indefinite');
  });

  it('im Kampf zählt der Anfall eigene Züge herunter', async () => {
    const { g, ivy, run, sheet, lose } = await setup('coc7', { san: 60, int: 70 });
    await run(g, {
      type: 'combat.add',
      entries: [{ name: 'Ivy', tokenId: null, characterId: ivy, hidden: false, initiative: 50 }],
    });
    await run(g, { type: 'combat.start' });
    const seen = await lose('6', [90, 30, 5, 7, 2]);
    expect(keys(seen.alexSaw)).toContain('logBoutNow');
    expect(sheet()).toMatchObject({ bout: 'flight', boutRounds: 2 });
    await run(g, { type: 'combat.next' });
    expect(sheet()['boutRounds']).toBe(1);
    expect(keys(await run(g, { type: 'combat.next' }))).toContain('logBoutOver');
    expect(sheet()['boutRounds']).toBe(0);
  });

  it('verdeckte Probe und NSC: Folgen liest nur die SL', async () => {
    const { g, npc, lose } = await setup('coc7', { san: 60, int: 70 });
    const blind = await lose('6', [90, 30, 5, 1, 4], { blind: true });
    expect(keys(blind.gmSaw)).toContain('logMadTemporary');
    expect(keys(blind.alexSaw)).toEqual([]);
    expect(keys(blind.beaSaw)).toEqual([]);
    const other = await lose('6', [90, 30, 5, 1, 4], {}, g, npc);
    expect(keys(other.gmSaw)).toContain('logMadTemporary');
    expect(keys(other.alexSaw)).toEqual([]);
  });

  it('von Hand nur durch die SL', async () => {
    const { g, a, ivy, run, sheet } = await setup('coc7', { san: 60 });
    const set = { type: 'madness.set', characterId: ivy, state: 'indefinite' } as const;
    expect(errors(await run(a, set))).toEqual(['forbidden']);
    await run(g, set);
    expect(sheet()['madness']).toBe('indefinite');
    await run(g, { ...set, state: 'none' });
    expect(sheet()['madness']).toBe('');
  });
});

describe('Bindungen und Zwischenzeit (Delta Green)', () => {
  const agent = { san: 50, pow: 10, cha: 12, wp: 8, bp: 45, bonds: 'Anna: 12\nMax: 8' };

  it('abwälzen einmal, nur am eigenen Bogen; Name der Bindung bleibt aus dem Protokoll', async () => {
    const { a, b, ivy, run, sheet, lose } = await setup('deltagreen', agent);
    const { id } = await lose('6', [90]);
    expect(sheet()).toMatchObject({ san: 44, bp: 34 });
    const msg = { type: 'bond.project', messageId: id, characterId: ivy, bond: 'Anna' } as const;
    expect(errors(await run(b, msg))).toEqual(['notFound']);
    const from = b.messages.length;
    dice.push(3);
    await run(a, msg);
    expect(sheet()).toMatchObject({ san: 47, bp: 45, wp: 5, bonds: 'Anna: 9\nMax: 8' });
    const seen = messages(b.messages.slice(from));
    expect(seen.at(-1)!.check!.targets[0]!.sanity).toMatchObject({ bonded: 3, loss: 3 });
    expect(JSON.stringify(seen)).not.toContain('Anna');
    expect(errors(await run(a, msg))).toEqual(['bondGone']);
  });

  it('Störung am Bruchpunkt, danach kein Abwälzen mehr', async () => {
    const { a, ivy, run, sheet, lose } = await setup('deltagreen', agent);
    const { id } = await lose('6', [90]);
    const ids = { messageId: id, characterId: ivy };
    dice.push(3);
    await run(a, { type: 'disorder.roll', ...ids });
    expect(sheet()['mindTraits']).toBe('paranoia');
    expect(errors(await run(a, { type: 'disorder.roll', ...ids }))).toEqual(['disorderGone']);
    expect(errors(await run(a, { type: 'bond.project', ...ids, bond: 'Anna' }))).toEqual([
      'bondGone',
    ]);
  });

  it('verdeckter Wurf: Spieler kann nichts daran ändern', async () => {
    const { a, ivy, run, lose } = await setup('deltagreen', agent);
    const { id } = await lose('6', [90], { blind: true });
    const ids = { messageId: id, characterId: ivy };
    expect(errors(await run(a, { type: 'disorder.roll', ...ids }))).toEqual(['forbidden']);
    expect(errors(await run(a, { type: 'bond.project', ...ids, bond: 'Anna' }))).toEqual([
      'forbidden',
    ]);
  });

  it('Zwischenzeit: SL öffnet, jeder Agent wählt einmal, NSC nicht', async () => {
    const { g, a, b, ivy, npc, run, sheet } = await setup('deltagreen', { ...agent, san: 40 });
    const spend = {
      type: 'downtime.spend',
      characterId: ivy,
      pursuit: 'nature',
      bond: 'Max',
    } as const;
    expect(errors(await run(a, spend))).toEqual(['downtimeNone']);
    expect(errors(await run(a, { type: 'downtime.open', days: 30 }))).toEqual(['forbidden']);
    await run(g, { type: 'downtime.open', days: 30 });
    expect(sheet()['downtime']).toBe(true);
    expect(sheet(npc)['downtime']).toBeUndefined();
    expect(errors(await run(a, { ...spend, bond: 'Niemand' }))).toEqual(['downtimeChoice']);
    const from = b.messages.length;
    dice.push(20, 4);
    await run(a, spend);
    expect(sheet()).toMatchObject({ san: 44, wp: 10, downtime: false, bonds: 'Anna: 12\nMax: 7' });
    const seen = messages(b.messages.slice(from)).at(-1)!;
    expect(seen.i18n).toMatchObject({
      key: 'logDowntime',
      params: { pursuit: 'nature', list: 'san:4;bond:-1' },
    });
    expect(JSON.stringify(seen)).not.toContain('Max');
    expect(errors(await run(a, spend))).toEqual(['downtimeNone']);
  });
});
