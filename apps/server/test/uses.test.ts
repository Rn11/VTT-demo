import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, Message, ServerMessage, SheetItem } from '@vtt/shared';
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
const isError = (m: ServerMessage) => m.type === 'error';
const errCode = (m: ServerMessage) => (m.type === 'error' ? m.code : null);

const item = (name: string, p: Partial<SheetItem> = {}): SheetItem => ({
  kind: 'item',
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...p,
});

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = g.state.players.find((p) => p.name === 'Alex')!.id;
  const sheet = charOf(
    await g.act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
      (m) => charOf(m)?.name === 'Ada',
    ),
  )!;
  const items = [
    item('Feuerball', { kind: 'ability', roll: '8d6', level: 3 }),
    item('Heiltrank', { roll: '2d4+2', qty: 1 }),
    item('Kurzbogen', { roll: '1d6', weapon: 'dex' }),
    item('Pfeile', { qty: 1 }),
    item('Zauberstab', { roll: '3d4', uses: 1, usesMax: 7 }),
  ];
  await g.act(
    {
      type: 'character.update',
      id: sheet.id,
      items,
      values: { dex: 14, slotMax3: 1, slot3: 1, hp: 2, hpMax: 18, hpTemp: 4 },
    },
    (m) => charOf(m)?.id === sheet.id && charOf(m)?.items.length === 5,
  );
  return { g, a, id: sheet.id };
}

describe('Verbrauch beim Würfeln', () => {
  it('zieht Zauberplatz, Trank, Munition und Ladung ab; leer = Fehler ohne Wurf', async () => {
    const { a, id } = await setup();
    const updated = (pred: (c: Character) => boolean) => (m: ServerMessage) =>
      charOf(m)?.id === id && pred(charOf(m)!);

    // Zauberplatz Grad 3.
    let c = charOf(
      await a.act(
        {
          type: 'spell.cast',
          label: 'Feuerball',
          as: id,
          damage: '8d6',
          targetIds: [],
          ability: 'dex',
          dc: 13,
          half: true,
          use: { item: 'Feuerball' },
        },
        updated((x) => x.values['slot3'] === 0),
      ),
    )!;
    expect(c.values['slot3']).toBe(0);
    const again = await a.act(
      {
        type: 'spell.cast',
        label: 'Feuerball',
        as: id,
        targetIds: [],
        ability: 'dex',
        dc: 13,
        half: true,
        use: { item: 'Feuerball' },
      },
      isError,
    );
    expect(errCode(again)).toBe('noSpellSlot');

    // Trank: Anzahl 1 → 0.
    c = charOf(
      await a.act(
        { type: 'dice.roll', expression: '2d4+2', as: id, use: { item: 'Heiltrank' } },
        updated((x) => x.items[1]!.qty === 0),
      ),
    )!;
    expect(c.items[1]!.qty).toBe(0);

    // Bogen: Pfeile 1 → 0, danach keine Munition.
    await a.act(
      { type: 'dice.roll', expression: 'd20+4', as: id, use: { item: 'Kurzbogen' } },
      updated((x) => x.items[3]!.qty === 0),
    );
    const before = a.messages.length;
    const noAmmo = await a.act(
      { type: 'dice.roll', expression: 'd20+4', as: id, use: { item: 'Kurzbogen' } },
      isError,
    );
    expect(errCode(noAmmo)).toBe('noAmmo');
    // Kein Wurf im Protokoll.
    expect((await a.settle(before)).some((m) => msgOf(m)?.kind === 'roll')).toBe(false);

    // Zauberstab: Ladung 1 → 0.
    await a.act(
      { type: 'dice.roll', expression: '3d4', as: id, use: { item: 'Zauberstab' } },
      updated((x) => x.items[4]!.uses === 0),
    );
  });

  it('Spieler können fremde Bögen nicht belasten', async () => {
    const { g, a, id } = await setup();
    const npc = charOf(
      await g.act(
        { type: 'character.create', name: 'Ork', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => charOf(m)?.name === 'Ork',
      ),
    )!;
    const r = await a.act(
      { type: 'dice.roll', expression: 'd20', as: npc.id, use: { item: 'Heiltrank' } },
      isError,
    );
    expect(errCode(r)).toBe('forbidden');
    expect(id).toBeTruthy();
  });
});

describe('Rast', () => {
  it('lange Rast füllt Plätze, Ladungen und TP; Protokoll meldet sie', async () => {
    const { g, a, id } = await setup();
    await a.act(
      { type: 'dice.roll', expression: '3d4', as: id, use: { item: 'Zauberstab' } },
      (m) => charOf(m)?.items[4]?.uses === 0,
    );
    const log = g.next((m) => msgOf(m)?.i18n?.key === 'logRestLong');
    const c = charOf(
      await a.act(
        { type: 'character.rest', id, kind: 'long' },
        (m) => charOf(m)?.id === id && charOf(m)?.values['hp'] === 18,
      ),
    )!;
    expect(c.values).toMatchObject({ hp: 18, hpTemp: 0, slot3: 1 });
    expect(c.items[4]!.uses).toBe(7);
    expect(msgOf(await log)?.i18n?.params).toEqual({ name: 'Ada' });
  });

  it('Spieler rasten nicht für fremde Bögen; NSC-Rast bleibt verdeckt', async () => {
    const { g, a } = await setup();
    const npc = charOf(
      await g.act(
        { type: 'character.create', name: 'Ork', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => charOf(m)?.name === 'Ork',
      ),
    )!;
    const r = await a.act({ type: 'character.rest', id: npc.id, kind: 'short' }, isError);
    expect(errCode(r)).toBe('notFound');
    const before = a.messages.length;
    const gmLog = await g.act(
      { type: 'character.rest', id: npc.id, kind: 'short' },
      (m) => msgOf(m)?.i18n?.key === 'logRestShort',
    );
    expect(msgOf(gmLog)?.hidden).toBe(true);
    expect((await a.settle(before)).some((m) => msgOf(m)?.i18n?.key === 'logRestShort')).toBe(
      false,
    );
  });
});

describe('Trefferwürfel und Gruppenrast', () => {
  it('Spieler gibt Trefferwürfel aus: Server würfelt, heilt, bucht ab, Protokoll', async () => {
    const { g, a, id } = await setup();
    await a.act(
      { type: 'character.update', id, values: { hitDice: '2W10', con: 14, hp: 2, hpMax: 18 } },
      (m) => charOf(m)?.values['hitDice'] === '2W10',
    );
    const log = g.next((m) => msgOf(m)?.i18n?.key === 'logHitDie');
    const c = charOf(
      await a.act(
        { type: 'character.hitDie', id, die: 10 },
        (m) => charOf(m)?.values['hdSpent10'] === 1,
      ),
    )!;
    const hp = Number(c.values['hp']);
    expect(hp).toBeGreaterThanOrEqual(5);
    expect(hp).toBeLessThanOrEqual(14);
    expect(msgOf(await log)?.i18n?.params).toMatchObject({
      name: 'Ada',
      die: '10',
      hp: String(hp - 2),
    });
    const wrong = await a.act({ type: 'character.hitDie', id, die: 8 }, isError);
    expect(errCode(wrong)).toBe('noHitDice');
  });

  it('Gruppenrast nur für die Spielleitung; lange Rast heilt alle Spielercharaktere', async () => {
    const { g, a, id } = await setup();
    const denied = await a.act({ type: 'party.rest', kind: 'long' }, isError);
    expect(errCode(denied)).not.toBeNull();
    const log = a.next((m) => msgOf(m)?.i18n?.key === 'logPartyRestLong');
    const c = charOf(
      await g.act(
        { type: 'party.rest', kind: 'long' },
        (m) => charOf(m)?.id === id && charOf(m)?.values['hp'] === 18,
      ),
    )!;
    expect(c.values).toMatchObject({ hp: 18, hpTemp: 0 });
    expect(msgOf(await log)?.hidden).toBe(false);
  });
});
