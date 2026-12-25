import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  builtinEntry,
  type Character,
  type ClientMessage,
  type ServerMessage,
  type Token,
} from '@vtt/shared';
import { adventureJson } from '../src/exporter';
import { getOne, toCharacter, toToken } from '../src/repo';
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

const wolf = builtinEntry('srd-m-wolf')!.monster!;
const bear = builtinEntry('srd-m-brown-bear')!.monster!;
const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? m.item : null;
const tokOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? m.item : null;
const isError = (code: string) => (m: ServerMessage) => m.type === 'error' && m.code === code;

/** Druidin Ada (Stufe 4, 30 TP) von Alex mit Figur, dazu Bea als fremde Spielerin. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const connect = async (agent: typeof gm) => {
    const c = await Client.connect(srv.base, adv.id, agent);
    open.push(c);
    return c;
  };
  const [g, a, b] = [await connect(gm), await connect(alex), await connect(bea)];
  const create = async (name: string, ownerPlayerId: string | null) =>
    charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId },
        (m) => charOf(m)?.name === name,
      ),
    )!.id;
  const ada = await create('Ada', a.state.me.playerId!);
  await g.act(
    {
      type: 'character.update',
      id: ada,
      values: { class: 'Druide 4', hp: 30, hpMax: 30, dex: 12, con: 14, wis: 18, slotMax1: 4 },
      items: [
        {
          kind: 'ability',
          name: 'Tiergestalt',
          qty: 1,
          note: '',
          roll: '',
          uses: 2,
          usesMax: 2,
        },
        {
          kind: 'item',
          name: 'Kampfstab',
          qty: 1,
          note: '',
          roll: 'd6',
          uses: null,
          usesMax: null,
        },
      ],
    },
    (m) => charOf(m)?.values['wis'] === 18,
  );
  const tokenId = tokOf(
    await g.act(
      { type: 'character.place', id: ada, x: 175, y: 175 },
      (m) => tokOf(m)?.name === 'Ada',
    ),
  )!.id;
  const sheet = (id = ada) => getOne(srv.db, 'characters', toCharacter, id, adv.id)!;
  const token = (id = tokenId) => getOne(srv.db, 'tokens', toToken, id, adv.id)!;
  /** Aktion senden, kurz warten, neue Nachrichten zurück. */
  const run = async (c: Client, msg: ClientMessage) => {
    const since = c.messages.length;
    c.send(msg);
    return c.settle(since);
  };
  const take = (c: Client, entryId = 'srd-m-wolf', mode: 'wild' | 'polymorph' = 'wild', id = ada) =>
    run(c, { type: 'form.take', characterId: id, entryId, mode });
  const hit = (c: Client, delta: number) =>
    run(c, { type: 'token.hpDelta', ids: [tokenId], delta });
  return { adv, g, a, b, ada, tokenId, sheet, token, run, take, hit, create };
}

describe('Gestalt annehmen', () => {
  it('Spieler bekommen nur Tiere des Regelstands', async () => {
    const { a, g, sheet, take, run } = await setup();
    await run(g, { type: 'edition.set', edition: '2024' });
    await take(a, 'srd-m-wolf');
    expect(sheet().form).toBeUndefined();
    await take(a, 'srd24-m-wolf');
    expect(sheet().form?.name).toBe('Wolf');
  });

  it('Tiergestalt: Werte, Bild und Größe wechseln, Nutzung verbraucht, zurück wie vorher', async () => {
    const { a, ada, sheet, token, take, run } = await setup();
    const before = { sheet: sheet(), token: token() };
    await take(a);
    expect(sheet().form).toEqual({
      mode: 'wild',
      entryId: 'srd-m-wolf',
      name: 'Wolf',
      hp: 30,
      hpMax: 30,
      left: 7200,
    });
    expect(sheet().values).toMatchObject({ ac: wolf.ac, hp: wolf.hp, wis: 18, slotMax1: 4 });
    expect(token()).toMatchObject({ hp: wolf.hp, hpMax: wolf.hp });
    // Das Bild wird beim ersten Mal erst gemalt und nachgereicht.
    await vi.waitFor(() => expect(token().assetId).not.toBeNull(), 5000);
    expect(token().assetId).not.toBe(before.token.assetId);

    await run(a, { type: 'form.end', characterId: ada });
    expect(token()).toEqual(before.token);
    expect(sheet().values).toEqual(before.sheet.values);
    expect(sheet().items.map((i) => [i.name, i.uses])).toEqual([
      ['Tiergestalt', 1],
      ['Kampfstab', null],
    ]);
    expect(sheet().form).toBeUndefined();
  });

  it('SL darf jedes Monster, große Gestalt wächst; später gesetzte Figur trägt sie auch', async () => {
    const { g, ada, tokenId, sheet, token, take, run } = await setup();
    await take(g, 'srd-m-brown-bear', 'polymorph');
    expect(token()).toMatchObject({ size: 2, hp: bear.hp });
    await run(g, { type: 'token.delete', id: tokenId });
    const placed = await run(g, { type: 'character.place', id: ada, x: 300, y: 300 });
    const id = placed.map(tokOf).find((t) => t?.characterId === ada)!.id;
    expect(token(id).size).toBe(2);
    await run(g, { type: 'form.end', characterId: ada });
    expect(token(id)).toMatchObject({ size: 1, hp: 30, assetId: null });
    expect(sheet().values['hp']).toBe(30);
  });

  it('lehnt Unerlaubtes ab und ändert nichts', async () => {
    const { g, a, b, ada, sheet, take, run, create } = await setup();
    expect((await take(a, 'srd-m-brown-bear')).some(isError('formNotAllowed'))).toBe(true);
    expect((await take(a, 'srd-m-wolf', 'polymorph')).some(isError('formNotAllowed'))).toBe(true);
    expect((await take(a, 'gibt-es-nicht')).some(isError('formNotAllowed'))).toBe(true);
    expect((await take(b)).some(isError('notFound'))).toBe(true);
    const npc = await create('Geheim', null);
    expect((await take(a, 'srd-m-wolf', 'wild', npc)).some(isError('notFound'))).toBe(true);
    expect(sheet().form).toBeUndefined();
    expect(sheet().items[0]!.uses).toBe(2);

    await take(a);
    expect((await take(a)).some(isError('formActive'))).toBe(true);
    const level = await run(g, { type: 'character.levelUp', id: ada, hp: 'average' });
    expect(level.some(isError('formActive'))).toBe(true);
    expect((await run(b, { type: 'form.end', characterId: ada })).some(isError('notFound'))).toBe(
      true,
    );
  });

  it('Mitspieler bekommen weder den gemerkten Bogen noch das alte Aussehen', async () => {
    const { g, b, take, create } = await setup();
    const since = b.messages.length;
    await take(g);
    const npc = await create('Wirt', null);
    await take(g, 'srd-m-wolf', 'polymorph', npc);
    const seen = JSON.stringify(await b.settle(since));
    expect(seen).not.toContain('"saved"');
    expect(seen).not.toContain('own_look');
    expect(seen).not.toContain('Wirt');
  });
});

describe('Schaden in der Gestalt', () => {
  it('0 TP: zurück mit Restschaden, ohne bewusstlos zu werden', async () => {
    const { a, sheet, token, take, hit } = await setup();
    await take(a);
    await hit(a, -(wolf.hp + 6));
    expect(sheet().form).toBeUndefined();
    expect(sheet().values['hp']).toBe(24);
    expect(token()).toMatchObject({ hp: 24, hpMax: 30, conditions: [] });
  });

  it('genau 0 TP: eigene TP unverändert; weniger Schaden: Gestalt bleibt', async () => {
    const { a, sheet, take, hit } = await setup();
    await take(a);
    await hit(a, -1);
    expect(sheet().form).toBeDefined();
    await hit(a, -(wolf.hp - 1));
    expect(sheet().form).toBeUndefined();
    expect(sheet().values['hp']).toBe(30);
  });

  it('Restschaden bis 0 macht bewusstlos, massiver tötet', async () => {
    const first = await setup();
    await first.take(first.a);
    await first.hit(first.a, -(wolf.hp + 40));
    expect(first.sheet().values['hp']).toBe(0);
    expect(first.sheet().conditions).toEqual(['unconscious']);
    expect((await first.take(first.a)).some(isError('formDown'))).toBe(true);
    await first.hit(first.g, 30);
    await first.take(first.a);
    await first.hit(first.a, -(wolf.hp + 60));
    expect(first.sheet().conditions).toContain('dead');
  });

  it('TP von Hand auf 0 (Figur oder Bogen) beendet die Gestalt ebenso', async () => {
    const { g, ada, tokenId, sheet, token, take, run } = await setup();
    await take(g);
    await run(g, { type: 'token.update', id: tokenId, hp: 0 });
    expect(sheet().form).toBeUndefined();
    expect(token().hp).toBe(30);
    await take(g);
    await run(g, { type: 'character.update', id: ada, values: { hp: 0 } });
    expect(sheet().form).toBeUndefined();
    expect(token().hp).toBe(30);
  });
});

describe('Gestalt und übrige Funktionen', () => {
  it('lange Rast beendet die Gestalt und füllt die eigenen Werte auf', async () => {
    const { a, ada, sheet, take, run } = await setup();
    await take(a);
    await run(a, { type: 'character.rest', id: ada, kind: 'long' });
    expect(sheet().form).toBeUndefined();
    expect(sheet().items[0]!.uses).toBe(2);
  });

  it('Export enthält die eigene Gestalt', async () => {
    const { adv, g, ada, tokenId, sheet, token, take } = await setup();
    const before = { sheet: sheet(), token: token() };
    await take(g, 'srd-m-brown-bear', 'polymorph');
    const data = adventureJson(srv.db, adv.id)!;
    const c = data.characters.find((x) => x.id === ada)!;
    expect(c.values).toEqual(before.sheet.values);
    expect(c.items).toEqual(before.sheet.items);
    expect(c).not.toHaveProperty('form');
    expect(data.tokens.find((x) => x.id === tokenId)).toMatchObject({ size: 1, hp: 30 });
  });

  it('Rückgängig holt nach dem Zurückverwandeln nicht das Aussehen der Gestalt zurück', async () => {
    const { g, ada, tokenId, token, take, run } = await setup();
    await take(g, 'srd-m-brown-bear', 'polymorph');
    await run(g, { type: 'token.update', id: tokenId, name: 'Bärin' });
    await run(g, { type: 'form.end', characterId: ada });
    await run(g, { type: 'history.undo' });
    expect(token()).toMatchObject({ name: 'Ada', size: 1, hp: 30, assetId: null });
  });

  it('in der Gestalt gelöschte Figur kommt nach dem Zurückverwandeln in eigener Gestalt wieder', async () => {
    const { g, ada, tokenId, token, take, run } = await setup();
    await take(g, 'srd-m-brown-bear', 'polymorph');
    await run(g, { type: 'token.delete', id: tokenId });
    await run(g, { type: 'form.end', characterId: ada });
    await run(g, { type: 'history.undo' });
    expect(token()).toMatchObject({ size: 1, hp: 30, assetId: null });
    await take(g, 'srd-m-brown-bear', 'polymorph');
    expect(token()).toMatchObject({ size: 2, hp: bear.hp });
  });

  it('vor dem Verwandeln gelöschte Figur kommt in der laufenden Gestalt wieder', async () => {
    const { g, tokenId, token, take, run } = await setup();
    await run(g, { type: 'token.delete', id: tokenId });
    await take(g, 'srd-m-brown-bear', 'polymorph');
    await run(g, { type: 'history.undo' });
    expect(token()).toMatchObject({ size: 2, hp: bear.hp });
  });

  it('vom Bogen gelöste Figur bekommt ihr eigenes Aussehen zurück', async () => {
    const { g, tokenId, token, take, run } = await setup();
    await take(g, 'srd-m-brown-bear', 'polymorph');
    await run(g, { type: 'token.update', id: tokenId, characterId: null });
    expect(token()).toMatchObject({ size: 1, hp: 30, assetId: null, characterId: null });
  });

  it('kopierter NSC in Gestalt lässt sich für sich zurückverwandeln', async () => {
    const { g, sheet, token, take, run, create } = await setup();
    const npc = await create('Wirt', null);
    await run(g, { type: 'character.update', id: npc, values: { hp: 8, hpMax: 8 } });
    const placed = await run(g, { type: 'character.place', id: npc, x: 400, y: 400 });
    const tok = placed.map(tokOf).find((t) => t?.characterId === npc)!;
    await take(g, 'srd-m-brown-bear', 'polymorph', npc);
    const pasted = await run(g, {
      type: 'token.paste',
      sceneId: tok.sceneId,
      copies: [{ id: tok.id, x: 500, y: 500 }],
    } as ClientMessage);
    const copy = pasted.map(tokOf).find((t) => t && t.id !== tok.id && t.characterId !== npc)!;
    await run(g, { type: 'form.end', characterId: copy.characterId! });
    expect(token(copy.id)).toMatchObject({ size: 1, hp: 8 });
    expect(sheet(npc).form).toBeDefined();
    expect(token(tok.id).size).toBe(2);
  });
});

describe('Verwandlung endet mit dem Zauber', () => {
  const HOUR = 3600;
  const concentrating = (c: Character) => c.conditions.includes('concentrating');

  /** Magierin Mia (NSC-Bogen ohne Figur) hält Adas Verwandlung in einen Braunbären. */
  async function polymorphed() {
    const s = await setup();
    const mia = await s.create('Mia', null);
    await s.run(s.g, {
      type: 'form.take',
      characterId: s.ada,
      entryId: 'srd-m-brown-bear',
      mode: 'polymorph',
      caster: mia,
    });
    return { ...s, mia };
  }

  it('mit der Konzentration des Wirkers', async () => {
    const { g, a, ada, mia, sheet, token, run } = await polymorphed();
    expect(sheet().form).toMatchObject({ left: HOUR });
    expect(concentrating(sheet(mia))).toBe(true);
    expect(JSON.stringify(a.messages)).not.toContain(mia);

    await run(g, { type: 'character.update', id: mia, conditions: [] });
    expect(sheet().form).toBeUndefined();
    expect(sheet(ada).values).toMatchObject({ hp: 30, hpMax: 30, wis: 18 });
    expect(token()).toMatchObject({ hp: 30, size: 1 });
  });

  it('nach einer Stunde Spielzeit, auch die Konzentration endet', async () => {
    const { g, mia, sheet, run } = await polymorphed();
    await run(g, { type: 'time.advance', seconds: HOUR - 60 });
    expect(sheet().form?.left).toBe(60);
    const seen = await run(g, { type: 'time.advance', seconds: 60 });
    expect(sheet().form).toBeUndefined();
    expect(concentrating(sheet(mia))).toBe(false);
    const keys = seen.flatMap((m) => (m.type === 'message' ? [m.item.i18n?.key] : []));
    expect(keys.filter((k) => k === 'logFormEnded')).toHaveLength(1);
    expect(keys).toContain('logBuffExpired');
  });

  it('fremde Verwandlung beendet nur die SL, nicht der Betroffene', async () => {
    const { g, a, ada, mia, sheet, run } = await polymorphed();
    const seen = await run(a, { type: 'form.end', characterId: ada });
    expect(seen.some(isError('formForeign'))).toBe(true);
    expect(sheet().form).toMatchObject({ foreign: true });
    await run(g, { type: 'form.end', characterId: ada });
    expect(sheet().form).toBeUndefined();
    expect(concentrating(sheet(mia))).toBe(false);
  });

  it('Schaden zurücknehmen holt keine Gestalt zurück, deren Wirker anderes hält', async () => {
    const { g, mia, tokenId, sheet, hit, run } = await polymorphed();
    const seen = await hit(g, -bear.hp);
    const entry = seen.flatMap((m) => (m.type === 'message' && m.item.hp ? [m.item.id] : []))[0]!;
    await run(g, {
      type: 'spell.buff',
      label: 'Segnen',
      as: mia,
      buff: 'bless',
      targetIds: [tokenId],
    });
    const undone = await run(g, { type: 'hp.undo', messageId: entry });
    expect(undone.some(isError('hpUndoStale'))).toBe(true);
    expect(sheet().form).toBeUndefined();
    expect(concentrating(sheet(mia))).toBe(true);
  });

  it('Gestalt fällt auf 0 TP: Wirker ist wieder frei', async () => {
    const { g, mia, sheet, hit } = await polymorphed();
    await hit(g, -bear.hp);
    expect(sheet().form).toBeUndefined();
    expect(sheet().values['hp']).toBe(30);
    expect(concentrating(sheet(mia))).toBe(false);
  });

  it('neues Ziel desselben Wirkers löst das alte ab', async () => {
    const { g, create, mia, sheet, run } = await polymorphed();
    const bob = await create('Bob', null);
    await run(g, {
      type: 'form.take',
      characterId: bob,
      entryId: 'srd-m-wolf',
      mode: 'polymorph',
      caster: mia,
    });
    expect(sheet().form).toBeUndefined();
    expect(sheet(bob).form?.name).toBe('Wolf');
    expect(concentrating(sheet(mia))).toBe(true);
  });

  it('Spieler hält die eigene Verwandlung selbst; schon gewirkter Zauber läuft weiter', async () => {
    const { g, a, ada, tokenId, sheet, take, run } = await setup();
    const spell = { kind: 'ability', qty: 1, note: '', roll: '', uses: null, usesMax: null };
    await run(g, {
      type: 'character.update',
      id: ada,
      items: [{ ...spell, kind: 'ability', name: 'Verwandlung' }],
    });
    await run(a, {
      type: 'spell.cast',
      label: 'Verwandlung',
      as: ada,
      targetIds: [tokenId],
      ability: 'wis',
      dc: 15,
      half: false,
      concentration: true,
    });
    const seen = await take(a, 'srd-m-wolf', 'polymorph');
    const keys = seen.flatMap((m) => (m.type === 'message' ? [m.item.i18n?.key] : []));
    expect(keys).not.toContain('logConcReplaced');
    expect(sheet().form).toMatchObject({ mode: 'polymorph', left: HOUR });
    expect(concentrating(sheet())).toBe(true);

    await run(a, { type: 'form.end', characterId: ada });
    expect(concentrating(sheet())).toBe(false);
  });

  it('ohne Wirker bleibt die Verwandlung; Tiergestalt hält halbe Druidenstufe', async () => {
    const { g, a, ada, sheet, take, run } = await setup();
    await take(g, 'srd-m-wolf', 'polymorph');
    await run(g, { type: 'time.advance', seconds: 10 * HOUR });
    expect(sheet().form?.name).toBe('Wolf');
    await run(g, { type: 'form.end', characterId: ada });

    await take(a);
    expect(sheet().form?.left).toBe(2 * HOUR);
    await run(g, { type: 'time.advance', seconds: 2 * HOUR });
    expect(sheet().form).toBeUndefined();
  });
});

describe('Regelstand 2024: temporäre TP statt eigener TP der Gestalt', () => {
  async function setup2024() {
    const t = await setup();
    await t.run(t.g, { type: 'edition.set', edition: '2024' });
    return t;
  }

  it('Tiergestalt: Schaden frisst erst die temporären, dann die eigenen TP; Gestalt bleibt', async () => {
    const { a, ada, sheet, token, take, hit, run } = await setup2024();
    await take(a, 'srd24-m-wolf');
    expect(sheet().values).toMatchObject({ hp: 30, hpMax: 30, hpTemp: 4 });
    await hit(a, -10);
    expect(sheet().form).toBeDefined();
    expect(sheet().values).toMatchObject({ hp: 24, hpTemp: '' });
    await run(a, { type: 'form.end', characterId: ada });
    expect(sheet().values['hp']).toBe(24);
    expect(token()).toMatchObject({ hp: 24, hpMax: 30, size: 1 });
  });

  it('Verwandlung endet ohne temporäre TP, Rückgängig bringt sie nicht durcheinander', async () => {
    const { g, sheet, token, take, hit } = await setup2024();
    await take(g, 'srd24-m-brown-bear', 'polymorph');
    const temp = Number(sheet().values['hpTemp']);
    expect(temp).toBeGreaterThan(10);
    await hit(g, -(temp - 1));
    expect(sheet().form).toBeDefined();
    await hit(g, -4);
    expect(sheet().form).toBeUndefined();
    expect(sheet().values).toMatchObject({ hp: 27, hpTemp: 0 });
    expect(token()).toMatchObject({ hp: 27, size: 1 });
  });

  it('SL streicht die temporären TP im Bogen: Verwandlung endet', async () => {
    const { g, ada, sheet, take, run } = await setup2024();
    await take(g, 'srd24-m-brown-bear', 'polymorph');
    await run(g, { type: 'character.update', id: ada, values: { hpTemp: 0 } });
    expect(sheet().form).toBeUndefined();
    expect(sheet().values['hp']).toBe(30);
  });

  it('Export sichert den eigenen Bogen mit den laufenden TP', async () => {
    const { adv, a, take, hit } = await setup2024();
    await take(a, 'srd24-m-wolf');
    await hit(a, -10);
    const json = JSON.stringify(adventureJson(srv.db, adv.id));
    expect(json).toContain('"hp":24');
    expect(json).not.toContain('"form"');
  });
});
