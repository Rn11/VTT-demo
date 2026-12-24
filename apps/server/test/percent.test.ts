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
const errors = (list: ServerMessage[]) => list.flatMap((m) => (m.type === 'error' ? [m.code] : []));

/** Ivy (Spieler Alex) und ein NSC; Bea schaut zu. */
async function setup(values: Character['values'], templateId = 'coc7') {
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
  /** Wurf aus dem Bogen; Ausdruck und Ziel des Clients sind absichtlich falsch. */
  const roll = async (field: string, thrown: number[], extra: object = {}, c = a, as = ivy) => {
    dice.push(...thrown);
    const seen = await run(c, {
      type: 'dice.roll',
      expression: '1',
      target: 1000,
      as,
      field,
      ...extra,
    });
    return messages(seen).at(-1)!;
  };
  const push = (m: Message, c = a) =>
    run(c, { type: 'percent.push', messageId: m.id, characterId: ivy });
  const luck = (m: Message, level: 'regular' | 'hard' | 'extreme', c = a) =>
    run(c, { type: 'percent.luck', messageId: m.id, characterId: ivy, level });
  return { g, a, b, ivy, npc, run, sheet, roll, push, luck };
}

describe('Prozentwurf vom Bogen', () => {
  it('rechnet Ausdruck und Ziel selbst; Erfolg setzt den Haken', async () => {
    const { roll, sheet } = await setup({ spot: 50 });
    const m = await roll('spot', [30]);
    expect(m).toMatchObject({ target: 50, roll: { total: 30, percent: { field: 'spot' } } });
    expect(sheet()['tick_spot']).toBe(true);
  });

  it('Bonuswürfel: niedrigster Zehner, kein Haken', async () => {
    const { roll, sheet } = await setup({ spot: 50 });
    const m = await roll('spot', [4, 7, 2], { tens: 1 });
    expect(m.roll).toMatchObject({ expression: 'd100b1', total: 24 });
    expect(sheet()['tick_spot']).toBeUndefined();
  });

  it('Delta Green: Fehlschlag setzt den Haken, kein Angebot', async () => {
    const { roll, sheet } = await setup({ search: 40 }, 'deltagreen');
    const m = await roll('search', [80]);
    expect(m.reroll).toBeUndefined();
    expect(sheet()['tick_search']).toBe(true);
  });

  it('NSC-Bögen der SL bekommen weder Haken noch Angebot', async () => {
    const { g, npc, roll, sheet } = await setup({ spot: 50, luck: 60 });
    expect((await roll('spot', [70], {}, g, npc)).reroll).toBeUndefined();
    await roll('spot', [20], {}, g, npc);
    expect(sheet(npc)['tick_spot']).toBeUndefined();
  });

  it('verdeckter Wurf der SL für den Bogen verrät nichts', async () => {
    const { g, roll, sheet } = await setup({ spot: 50, luck: 60 });
    expect((await roll('spot', [70], { hidden: true }, g)).reroll).toBeUndefined();
    await roll('spot', [20], { hidden: true }, g);
    expect(sheet()['tick_spot']).toBeUndefined();
  });
});

describe('Forcieren und Glück', () => {
  it('forciert einmal, danach ist Schluss; Erfolg gibt den Haken', async () => {
    const { roll, push, sheet, luck } = await setup({ spot: 50, luck: 60 });
    const m = await roll('spot', [70]);
    expect(m.reroll).toHaveLength(1);
    dice.push(20);
    const after = messages(await push(m)).at(-1)!;
    expect(after.roll).toMatchObject({ total: 20, percent: { pushed: true } });
    expect(after.reroll).toBeUndefined();
    expect(sheet()['tick_spot']).toBe(true);
    expect(errors(await push(m))).toEqual(['percentGone']);
    expect(errors(await luck(m, 'hard'))).toEqual(['percentGone']);
  });

  it('Glück senkt den Wurf und wird abgezogen, kein Haken', async () => {
    const { roll, luck, push, sheet } = await setup({ spot: 50, luck: 30 });
    const m = await roll('spot', [70]);
    expect(errors(await luck(m, 'hard'))).toEqual(['percentGone']);
    const after = messages(await luck(m, 'regular')).at(-1)!;
    expect(after.roll).toMatchObject({ total: 50, percent: { luck: 20 } });
    expect(sheet()).toMatchObject({ luck: 10 });
    expect(sheet()['tick_spot']).toBeUndefined();
    expect(errors(await push(m))).toEqual(['percentGone']);
  });

  it('nur der letzte Wurf bleibt änderbar, auch wenn der neue nichts anbietet', async () => {
    const { roll, push } = await setup({ spot: 50, san: 40 });
    const m = await roll('spot', [70]);
    await roll('san', [60]);
    expect(errors(await push(m))).toEqual(['percentGone']);
  });

  it('fremde Spieler dürfen nicht, die SL schon', async () => {
    const { b, g, roll, push } = await setup({ spot: 50, luck: 30 });
    const m = await roll('spot', [70]);
    expect(errors(await push(m, b))).toEqual(['forbidden']);
    dice.push(80);
    expect(messages(await push(m, g)).at(-1)!.roll!.total).toBe(80);
  });
});

describe('Angeforderte Probe', () => {
  const request = (ivy: string, extra: object = {}): ClientMessage => ({
    type: 'check.request',
    field: 'spot',
    characterIds: [ivy],
    ...extra,
  });

  it('Strafwürfel der SL gilt, Forcieren ändert das Ergebnis der Probe', async () => {
    const { g, a, ivy, run, push, sheet } = await setup({ spot: 50 });
    const asked = messages(await run(g, request(ivy, { tens: -1 }))).at(-1)!;
    expect(asked.check!.tens).toBe(-1);
    dice.push(4, 2, 7);
    const roll: ClientMessage = { type: 'check.roll', messageId: asked.id, characterIds: [ivy] };
    const m = messages(await run(a, roll)).at(-1)!;
    expect(m.check!.targets[0]).toMatchObject({ outcome: 'fail', roll: { total: 74 } });
    dice.push(1, 2, 3);
    const after = messages(await push(m)).at(-1)!;
    expect(after.check!.targets[0]).toMatchObject({ outcome: 'success', roll: { total: 31 } });
    expect(sheet()['tick_spot']).toBe(true);
  });

  it('verdeckte Probe: kein Haken, kein Angebot', async () => {
    const { g, a, ivy, run, sheet, push } = await setup({ spot: 50, luck: 60 });
    for (const thrown of [20, 70]) {
      const asked = messages(await run(g, request(ivy, { blind: true }))).at(-1)!;
      dice.push(thrown);
      const m = messages(
        await run(a, { type: 'check.roll', messageId: asked.id, characterIds: [ivy] }),
      ).at(-1)!;
      expect(m.reroll).toBeUndefined();
      expect(m.check!.targets[0]!.roll).toBeNull();
      expect(errors(await push(m))).toEqual(['percentGone']);
    }
    expect(sheet()['tick_spot']).toBeUndefined();
  });
});

describe('Steigerungsphase', () => {
  it('nur die SL; NSC bleiben außen vor', async () => {
    const { g, a, b, npc, run, sheet } = await setup({ spot: 50, tick_spot: true });
    expect(errors(await run(a, { type: 'percent.improve' }))).toEqual(['forbidden']);
    dice.push(80, 6);
    const since = b.messages.length;
    await run(g, { type: 'percent.improve' });
    expect(sheet()).toMatchObject({ spot: 56, tick_spot: false });
    expect(sheet(npc)).toMatchObject({ spot: 50, tick_spot: true });
    const log = messages(await b.settle(since, 0));
    expect(log.map((m) => m.text)).toEqual(['Steigerung Ivy: Verborgenes erkennen 50 → 56']);
    expect(errors(await run(g, { type: 'percent.improve' }))).toEqual(['improveNone']);
  });
});

describe('Weitere Fertigkeiten (Textzeilen)', () => {
  const text = 'Notiz\nReiten 40 %\nTanzen: 30%';

  it('Probe auf eine Textzeile: Wert vom Bogen, Haken, nur für Bögen mit der Zeile', async () => {
    const { g, a, b, ivy, npc, run, sheet } = await setup({ otherSkills: text });
    const ask = (field: string, characterIds: string[]) =>
      run(g, { type: 'check.request', field, characterIds });
    const asked = messages(await ask('line:Reiten', [ivy])).at(-1)!;
    expect(asked).toMatchObject({ text: 'Reiten', check: { field: 'line:Reiten' } });
    dice.push(35);
    const done = await run(a, { type: 'check.roll', messageId: asked.id, characterIds: [ivy] });
    expect(messages(done).at(-1)!.check!.targets[0]).toMatchObject({
      outcome: 'success',
      target: 40,
    });
    expect(sheet()['otherSkills']).toContain('Reiten 40 % ✓');
    expect(errors(await ask('line:Latein', [ivy]))).toEqual(['checkField']);
    // Wer nur NSC fragt, verrät den Spielern nicht einmal die Fertigkeit.
    const since = b.messages.length;
    const secret = messages(await ask('line:Tanzen', [npc])).at(-1)!;
    expect(secret.check!.targets).toHaveLength(1);
    expect(messages(await b.settle(since, 0))).toEqual([]);
  });

  it('Server liest den Wert aus der Zeile; Forcieren setzt den Haken in den Text', async () => {
    const { roll, push, sheet } = await setup({ otherSkills: text, luck: 60 });
    const m = await roll('line:Reiten', [70], { label: 'Reiten' });
    expect(m).toMatchObject({ target: 40, roll: { total: 70, percent: { field: 'line:Reiten' } } });
    expect(sheet()['otherSkills']).toBe(text);
    dice.push(20);
    expect(messages(await push(m)).at(-1)!.roll).toMatchObject({ total: 20 });
    expect(sheet()['otherSkills']).toBe('Notiz\nReiten 40 % ✓\nTanzen: 30%');
  });

  it('Glück hilft, ohne Haken; Finanzkraft bekommt nie einen', async () => {
    const { roll, luck, sheet } = await setup({
      otherSkills: `${text}\nFinanzkraft 50 %`,
      luck: 60,
    });
    await luck(await roll('line:Tanzen', [40]), 'regular');
    expect(sheet()['luck']).toBe(50);
    await roll('line:Finanzkraft', [10]);
    expect(sheet()['otherSkills']).not.toContain('✓');
  });

  it('verdeckter Wurf und NSC bleiben ohne Haken', async () => {
    const { g, npc, roll, sheet } = await setup({ otherSkills: text });
    await roll('line:Reiten', [10], { hidden: true }, g);
    await roll('line:Reiten', [10], {}, g, npc);
    expect(sheet()['otherSkills']).toBe(text);
    expect(sheet(npc)['otherSkills']).toBe(text);
  });

  it('Haken von Hand trifft nur die Zeile im aktuellen Text; Fremde dürfen nicht', async () => {
    const { a, b, ivy, run, sheet } = await setup({ otherSkills: text });
    const tick = (name: string, on: boolean, c = a) =>
      run(c, { type: 'character.update', id: ivy, values: { [`tick_line:${name}`]: on } });
    await run(a, {
      type: 'character.update',
      id: ivy,
      values: { otherSkills: `${text}\nNeu 5 %` },
    });
    await tick('Reiten', true);
    await tick('Tanzen', true);
    await tick('Reiten', false);
    await tick('Weg', true);
    expect(sheet()).toEqual({ otherSkills: 'Notiz\nReiten 40 %\nTanzen: 30% ✓\nNeu 5 %' });
    expect((await tick('Neu', true, b)).some((m) => m.type === 'error')).toBe(true);
    expect(sheet()['otherSkills']).not.toContain('Neu 5 % ✓');
  });

  it('Steigerungsphase hebt die Zeile und meldet sie', async () => {
    const { g, b, run, sheet } = await setup({ otherSkills: 'Taktik 20 % ✓' }, 'deltagreen');
    dice.push(3);
    const since = b.messages.length;
    await run(g, { type: 'percent.improve' });
    expect(sheet()['otherSkills']).toBe('Taktik 23 %');
    expect(messages(await b.settle(since, 0)).map((m) => m.text)).toEqual([
      'Steigerung Ivy: Taktik 20 → 23',
    ]);
  });
});
