import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  catalogItem,
  requiredRight,
  type Character,
  type ClientMessage,
  type Message,
  type ServerMessage,
  type SheetItem,
  type SpellArea,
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
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const errCode = (m: ServerMessage) => (m.type === 'error' ? m.code : null);
const staff = (name: string, p: Partial<SheetItem> = {}): SheetItem => ({
  ...catalogItem(name)!,
  attuned: true,
  ...p,
});

/** Ada (Spieler Alex) mit Figur und den genannten Gegenständen. */
async function setup(items: SheetItem[]) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const owner = g.state.players.find((p) => p.name === 'Alex')!.id;
  const ada = charOf(
    await g.act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: owner },
      (m) => charOf(m)?.name === 'Ada',
    ),
  )!;
  const at = { x: 100, y: 100, size: 1, hidden: false, assetId: null, color: '#aa3333' };
  const sceneId = g.state.adventure.activeSceneId!;
  const made = await g.act(
    { type: 'token.create', sceneId, name: 'Ada', ownerPlayerId: owner, ...at },
    (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === 'Ada',
  );
  const token = (made as { item: { id: string } }).item.id;
  await g.act(
    { type: 'token.update', id: token, characterId: ada.id },
    (m) => m.type === 'upsert' && m.kind === 'token' && m.item.characterId === ada.id,
  );
  const values = { class: 'Magier 5', int: 16, prof: 3, hp: 20, hpMax: 20 };
  await a.act({ type: 'character.update', id: ada.id, items }, (m) => !!charOf(m)?.items.length);
  await g.act(
    { type: 'character.update', id: ada.id, values },
    (m) => charOf(m)?.values['int'] === 16,
  );
  const sheet = async () => {
    await a.settle(a.messages.length);
    return a.messages
      .map(charOf)
      .filter((c) => c?.id === ada.id)
      .at(-1)!;
  };
  return { g, a, id: ada.id, token, sceneId, sheet };
}

describe('Zauber aus Stäben', () => {
  it('wirken mit eigenen Kosten; reichen die Ladungen nicht, passiert nichts', async () => {
    const { a, id, sheet } = await setup([staff('Stab des Feuers', { uses: 4 })]);
    const cast: ClientMessage = {
      type: 'spell.cast',
      label: 'Feuerball (Stab des Feuers) (Grad 3)',
      as: id,
      ability: 'dex',
      dc: 14,
      half: true,
      damage: '8d6',
      targetIds: [],
      use: { item: 'Stab des Feuers', spell: 'Feuerball', slot: 3 },
    };
    await a.act(cast, (m) => !!msgOf(m)?.roll);
    expect((await sheet()).items[0]!.uses).toBe(1);
    await a.act(cast, (m) => errCode(m) === 'noUses');
    expect((await sheet()).items[0]!.uses).toBe(1);
  });

  it('ohne eigene Regel: ansagen, bezahlen, konzentrieren', async () => {
    const { a, id, sheet } = await setup([
      staff('Stab der Macht'),
      staff('Stab der Bezauberung', { attuned: false }),
    ]);
    const say = { type: 'spell.use' as const, as: id };
    await a.act(
      {
        ...say,
        label: 'Schweben (Stab der Macht)',
        use: { item: 'Stab der Macht', spell: 'Schweben', slot: 2 },
        concentration: true,
      },
      (m) => msgOf(m)?.text === 'Schweben (Stab der Macht)',
    );
    expect((await sheet()).items[0]!.uses).toBe(18);
    const idle = { item: 'Stab der Bezauberung', spell: 'Sprachen verstehen' };
    await a.act({ ...say, label: 'x', use: idle }, (m) => errCode(m) === 'notAttuned');
    // Ohne Recht „Frei würfeln“ geht auch das Ansagen nicht.
    expect(requiredRight(say)).toBe('dice');
    await a.act(
      { ...say, label: 'x', use: { item: 'Stab der Macht' } },
      (m) => errCode(m) === 'forbidden',
    );
  });

  it('als Fläche: Spieler nur mit dem Zauber des Stabs, SG vom Gegenstand', async () => {
    const wand = staff('Stab des Feuers');
    const spells = wand.spells!.map((s) => ({ ...s, dc: 17 }));
    const { a, g, id, sceneId, sheet } = await setup([{ ...wand, spells }]);
    const cast = {
      type: 'area.cast' as const,
      label: 'Feuerwand (Stab des Feuers) (Grad 4)',
      as: id,
      at: { x: 200, y: 200 },
      cells: 4,
      affects: 'all' as const,
      effect: { ability: 'dex' as const, dc: 40, half: true, damage: '5d8' },
      rounds: 10,
    };
    await a.act(cast, (m) => errCode(m) === 'forbidden');
    await a.act(
      { ...cast, use: { item: wand.name, spell: 'Feuerball' } },
      (m) => errCode(m) === 'forbidden',
    );
    a.send({ ...cast, use: { item: wand.name, spell: 'Feuerwand', slot: 4 } });
    await a.settle(a.messages.length);
    const placed = g.messages;
    const areas = placed.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'scene' && m.item.id === sceneId
        ? ((m.item as { areas?: SpellArea[] }).areas ?? [])
        : [],
    );
    expect(areas.at(-1)?.effect?.dc).toBe(17);
    expect((await sheet()).items[0]!.uses).toBe(6);
  });

  it('Schriftrolle aus dem Kompendium: stapelt, verbraucht sich, nichts für Monster', async () => {
    const { a, id, sheet } = await setup([staff('Stab des Feuers')]);
    const give = {
      type: 'compendium.give' as const,
      entryId: 'srd-s-fireball',
      scroll: true,
      target: { kind: 'character' as const, id },
    };
    await a.act(give, (m) => charOf(m)?.items.length === 2);
    await a.act(give, (m) => charOf(m)?.items[1]?.qty === 2);
    const scroll = (await sheet()).items[1]!;
    expect(scroll).toMatchObject({ kind: 'item', name: 'Schriftrolle: Feuerball' });
    await a.act(
      {
        type: 'spell.use',
        label: 'Feuerball (Schriftrolle)',
        as: id,
        use: { item: scroll.name, spell: 'Feuerball', slot: 3 },
      },
      (m) => charOf(m)?.items[1]?.qty === 1,
    );
    await a.act({ ...give, entryId: 'srd-i-rope' }, (m) => errCode(m) === 'notAnItem');
  });

  it('ungültige Würfel an einem Zauber lehnt der Server ab', async () => {
    const it_ = staff('Stab des Feuers');
    const { a, id } = await setup([it_]);
    const spells = it_.spells!.map((s) => ({ ...s, roll: 'Unfug' }));
    await a.act(
      { type: 'character.update', id, items: [{ ...it_, spells }] },
      (m) => errCode(m) === 'quickRollInvalid',
    );
  });
});
