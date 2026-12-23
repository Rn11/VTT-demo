import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, Message, ServerMessage } from '@vtt/shared';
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
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const errCode = (m: ServerMessage) => (m.type === 'error' ? m.code : null);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bo = await joinPlayer(srv.base, adv.inviteToken, 'Bo');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bo);
  open.push(g, a, b);
  const alexId = g.state.players.find((p) => p.name === 'Alex')!.id;
  const make = async (name: string, templateId: string, owner: string | null) =>
    charOf(
      await g.act(
        { type: 'character.create', name, templateId, ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
  return { g, a, b, alexId, make };
}

describe('Stufenaufstieg', () => {
  it('Spieler steigt mit eigenem Bogen auf: Durchschnitt + KO, Protokoll für alle', async () => {
    const { g, a, b, alexId, make } = await setup();
    const ada = await make('Ada', 'dnd5e', alexId);
    await g.act(
      {
        type: 'character.update',
        id: ada.id,
        values: { class: 'Kämpfer 4', con: 14, hpMax: 36, hp: 30, prof: 2 },
      },
      (m) => charOf(m)?.values['class'] === 'Kämpfer 4',
    );
    const seen = b.next((m) => msgOf(m)?.i18n?.key === 'logLevelUpDone');
    const up = await a.act(
      { type: 'character.levelUp', id: ada.id, cls: 'fighter', hp: 'average', lang: 'de' },
      (m) => charOf(m)?.values['class'] === 'Kämpfer 5',
    );
    expect(charOf(up)!.values).toMatchObject({ hpMax: 44, hp: 38, prof: 3, hitDice: '5W10' });
    expect(msgOf(await seen)!.i18n?.params).toMatchObject({ name: 'Ada', level: '5', hp: '8' });
  });

  it('Wurf auf dem Server, fester Wert, fremder Bogen verboten', async () => {
    const { g, b, alexId, make } = await setup();
    const ada = await make('Ada', 'dnd5e', alexId);
    const rolled = await g.act(
      { type: 'character.levelUp', id: ada.id, cls: 'wizard', hp: 'roll' },
      (m) => charOf(m)?.id === ada.id,
    );
    const hp = Number(charOf(rolled)!.values['hpMax']);
    expect(hp).toBeGreaterThanOrEqual(1);
    expect(hp).toBeLessThanOrEqual(6);
    expect(charOf(rolled)!.values['class']).toBe('Magier 2');
    const fixed = await g.act(
      { type: 'character.levelUp', id: ada.id, cls: 'wizard', hp: 'fixed', hpFixed: 5 },
      (m) => charOf(m)?.values['class'] === 'Magier 3',
    );
    expect(charOf(fixed)!.values['hpMax']).toBe(hp + 5);
    const denied = await b.act({ type: 'character.levelUp', id: ada.id, hp: 'average' }, (m) =>
      Boolean(errCode(m)),
    );
    expect(errCode(denied)).toBe('notFound');
  });

  it('Unterklasse und Attributswerterhöhung werden gespeichert, Obergrenze geprüft', async () => {
    const { g, a, alexId, make } = await setup();
    const ada = await make('Ada', 'dnd5e', alexId);
    await g.act(
      {
        type: 'character.update',
        id: ada.id,
        values: { class: 'Kämpfer 3', con: 13, str: 19, hpMax: 28, hp: 28, prof: 2 },
      },
      (m) => charOf(m)?.values['class'] === 'Kämpfer 3',
    );
    const capped = await a.act(
      {
        type: 'character.levelUp',
        id: ada.id,
        cls: 'fighter',
        hp: 'average',
        asi: { plus: ['str', 'str'] },
      },
      (m) => Boolean(errCode(m)),
    );
    expect(errCode(capped)).toBe('levelUpAsiCap');
    const up = await a.act(
      {
        type: 'character.levelUp',
        id: ada.id,
        cls: 'fighter',
        hp: 'average',
        asi: { plus: ['str', 'con'] },
        lang: 'de',
      },
      (m) => charOf(m)?.values['class'] === 'Kämpfer 4',
    );
    // KO 13 → 14: +3 rückwirkend, Durchschnitt 6 + 2.
    expect(charOf(up)!.values).toMatchObject({ str: 20, con: 14, hpMax: 39, hp: 39 });
    expect(String(charOf(up)!.values['features'])).toContain('ST +1, KO +1');
  });

  it('Bogen ohne Stufen lehnt ab', async () => {
    const { g, make } = await setup();
    const npc = await make('Prof', 'coc7', null);
    const err = await g.act({ type: 'character.levelUp', id: npc.id, hp: 'average' }, (m) =>
      Boolean(errCode(m)),
    );
    expect(errCode(err)).toBe('levelUpUnsupported');
  });

  it('neue Zauber landen im Bogen, Protokoll nennt sie; falsche Wahl wird abgelehnt', async () => {
    const { g, a, alexId, make } = await setup();
    const mia = await make('Mia', 'dnd5e', alexId);
    await g.act(
      { type: 'character.update', id: mia.id, values: { class: 'Magier 4', int: 16, hpMax: 18 } },
      (m) => charOf(m)?.values['class'] === 'Magier 4',
    );
    const bad = await a.act(
      {
        type: 'character.levelUp',
        id: mia.id,
        cls: 'wizard',
        hp: 'average',
        spells: ['cone-of-cold'],
      },
      (m) => errCode(m) !== null,
    );
    expect(errCode(bad)).toBe('levelUpSpells');
    const log = a.next((m) => msgOf(m)?.i18n?.key === 'logLevelUpSpellsDone');
    const up = await a.act(
      {
        type: 'character.levelUp',
        id: mia.id,
        cls: 'wizard',
        hp: 'average',
        spells: ['fireball'],
        lang: 'de',
      },
      (m) => charOf(m)?.values['class'] === 'Magier 5',
    );
    expect(charOf(up)!.items.map((i) => i.name)).toEqual(['Feuerball']);
    expect(msgOf(await log)!.i18n?.params).toMatchObject({ spells: 'Feuerball' });
  });

  it('Zauberer tauscht einen Zauber; Kleriker des Lebens erhält Domänenzauber', async () => {
    const { g, a, alexId, make } = await setup();
    const zora = await make('Zora', 'dnd5e', alexId);
    const spell = (name: string, level: number) => ({
      kind: 'ability' as const,
      name,
      qty: 1,
      note: '',
      roll: '',
      uses: null,
      usesMax: null,
      level,
    });
    await g.act(
      {
        type: 'character.update',
        id: zora.id,
        values: { class: 'Zauberer 4', cha: 16, hpMax: 18 },
        items: [spell('Schild', 1), spell('Magisches Geschoss', 1)],
      },
      (m) => charOf(m)?.values['class'] === 'Zauberer 4',
    );
    const bad = await a.act(
      {
        type: 'character.levelUp',
        id: zora.id,
        cls: 'sorcerer',
        hp: 'average',
        swap: { out: 'Gibt es nicht', in: 'fireball' },
      },
      (m) => errCode(m) !== null,
    );
    expect(errCode(bad)).toBe('levelUpSpells');
    const log = a.next((m) => msgOf(m)?.i18n?.key === 'logLevelUpSpellsDone');
    const up = await a.act(
      {
        type: 'character.levelUp',
        id: zora.id,
        cls: 'sorcerer',
        hp: 'average',
        spells: ['haste'],
        swap: { out: 'Schild', in: 'fireball' },
        lang: 'de',
      },
      (m) => charOf(m)?.values['class'] === 'Zauberer 5',
    );
    expect(charOf(up)!.items.map((i) => i.name)).toEqual([
      'Magisches Geschoss',
      'Hast',
      'Feuerball',
      // Vorrat der Metamagie: fehlt er, legt ihn der Aufstieg an (#195).
      'Zauberpunkte',
    ]);
    expect(msgOf(await log)!.i18n?.params).toMatchObject({
      spells: 'Hast, Schild → Feuerball',
    });

    const kim = await make('Kim', 'dnd5e', alexId);
    await g.act(
      {
        type: 'character.update',
        id: kim.id,
        values: { class: 'Kleriker 2', wis: 16, hpMax: 14 },
        items: [spell('Segnen', 1)],
      },
      (m) => charOf(m)?.values['class'] === 'Kleriker 2',
    );
    const kup = await a.act(
      { type: 'character.levelUp', id: kim.id, cls: 'cleric', hp: 'average', sub: 'Leben' },
      (m) => String(charOf(m)?.values['class'] ?? '').includes('3'),
    );
    const items = charOf(kup)!.items;
    expect(items.filter((i) => i.alwaysPrepared).map((i) => i.name)).toEqual([
      'Segnen',
      'Wunden heilen',
      'Schwache Genesung',
      'Spirituelle Waffe',
    ]);
  });
});
