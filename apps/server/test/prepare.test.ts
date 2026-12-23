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
const errCode = (m: ServerMessage) => (m.type === 'error' ? m.code : null);
const isError = (m: ServerMessage) => m.type === 'error';

const spell = (name: string, level: number): SheetItem => ({
  kind: 'ability',
  name,
  qty: 1,
  note: '',
  roll: '2d8',
  uses: null,
  usesMax: null,
  level,
});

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
  const sheet = charOf(
    await g.act(
      { type: 'character.create', name: 'Ilse', templateId: 'dnd5e', ownerPlayerId: alexId },
      (m) => charOf(m)?.name === 'Ilse',
    ),
  )!;
  await g.act(
    {
      type: 'character.update',
      id: sheet.id,
      items: [spell('Wunden heilen', 1), spell('Lenkendes Geschoss', 1), spell('Segnen', 1)],
      values: { class: 'Kleriker 1', wis: 12, slotMax1: 2, slot1: 2 },
    },
    (m) => charOf(m)?.id === sheet.id && charOf(m)?.items.length === 3,
  );
  return { g, a, b, id: sheet.id };
}

const flags = (c: Character) => c.items.map((it) => it.prepared);

describe('Zauber vorbereiten', () => {
  it('Spieler bereitet vor, Grenze und Sperre bis zur langen Rast; SL darf immer', async () => {
    const { g, a, b, id } = await setup();
    const tooMany = await a.act(
      { type: 'character.prepare', id, spells: ['Wunden heilen', 'Segnen', 'Lenkendes Geschoss'] },
      isError,
    );
    expect(errCode(tooMany)).toBe('prepareTooMany');

    const bLog = b.next((m) => msgOf(m)?.i18n?.key === 'logPrepared');
    const c = charOf(
      await a.act(
        { type: 'character.prepare', id, spells: ['Wunden heilen', 'Segnen'] },
        (m) => charOf(m)?.id === id && charOf(m)!.items.some((it) => it.prepared),
      ),
    )!;
    expect(flags(c)).toEqual([true, false, true]);
    expect(msgOf(await bLog)?.text).toBe('Ilse bereitet 2 Zauber vor.');

    const locked = await a.act({ type: 'character.prepare', id, spells: ['Segnen'] }, isError);
    expect(errCode(locked)).toBe('prepareLocked');

    // Unvorbereiteter Zauber lässt sich nicht wirken.
    const cast = await a.act(
      {
        type: 'dice.roll',
        expression: '2d8',
        label: 'Lenkendes Geschoss',
        as: id,
        hidden: false,
        use: { item: 'Lenkendes Geschoss' },
      },
      isError,
    );
    expect(errCode(cast)).toBe('spellNotPrepared');

    // Bogen-Bearbeitung durch den Spieler ändert die Markierungen nicht.
    const edited = charOf(
      await a.act(
        {
          type: 'character.update',
          id,
          items: c.items.map((it) => ({ ...it, prepared: true, note: 'x' })),
        },
        (m) => charOf(m)?.id === id && charOf(m)!.items[0]!.note === 'x',
      ),
    )!;
    expect(flags(edited)).toEqual([true, false, true]);

    // Merker setzt nur der Server; Löschen + neu Anlegen macht Zauber nicht bereit.
    const reset = charOf(
      await a.act(
        {
          type: 'character.update',
          id,
          values: { prepOpen: true, prepActive: false, wis: 14 },
          items: [spell('Lenkendes Geschoss', 1)],
        },
        (m) => charOf(m)?.id === id && charOf(m)!.items.length === 1,
      ),
    )!;
    expect(reset.values['prepActive']).toBe(true);
    expect(reset.values['prepOpen']).toBeUndefined();
    expect(reset.items[0]!.prepared).toBe(false);
    const stillLocked = await a.act(
      { type: 'dice.roll', expression: '2d8', as: id, use: { item: 'Lenkendes Geschoss' } },
      isError,
    );
    expect(errCode(stillLocked)).toBe('spellNotPrepared');
    await g.act(
      { type: 'character.update', id, items: c.items },
      (m) => charOf(m)?.id === id && charOf(m)!.items.length === 3,
    );

    // SL korrigiert jederzeit.
    const byGm = charOf(
      await g.act(
        { type: 'character.prepare', id, spells: ['Lenkendes Geschoss'] },
        (m) => charOf(m)?.id === id && charOf(m)!.items[1]!.prepared === true,
      ),
    )!;
    expect(flags(byGm)).toEqual([false, true, false]);

    // Lange Rast öffnet die Vorbereitung wieder.
    await a.act(
      { type: 'character.rest', id, kind: 'long' },
      (m) => charOf(m)?.id === id && charOf(m)!.values['prepOpen'] === true,
    );
    const again = charOf(
      await a.act(
        { type: 'character.prepare', id, spells: ['Segnen'] },
        (m) => charOf(m)?.id === id && charOf(m)!.items[2]!.prepared === true,
      ),
    )!;
    expect(again.values['prepOpen']).toBeUndefined();
  });

  it('Stufenaufstieg öffnet neue Vorbereitung, neue Grenze', async () => {
    const { a, id } = await setup();
    await a.act(
      { type: 'character.prepare', id, spells: ['Segnen'] },
      (m) => charOf(m)?.id === id && charOf(m)!.values['prepActive'] === true,
    );
    const up = charOf(
      await a.act(
        { type: 'character.levelUp', id, cls: 'cleric', hp: 'average' },
        (m) => charOf(m)?.id === id && charOf(m)!.values['class'] === 'Kleriker 2',
      ),
    )!;
    expect(up.values['prepOpen']).toBe(true);
    const after = charOf(
      await a.act(
        {
          type: 'character.prepare',
          id,
          spells: ['Segnen', 'Wunden heilen', 'Lenkendes Geschoss'],
        },
        (m) => charOf(m)?.id === id && charOf(m)!.items[0]!.prepared === true,
      ),
    )!;
    // Stufe 2 bringt den Zähler der Göttlichen Macht mit; er ist kein Zauber.
    expect(after.items.at(-1)!.name).toBe('Göttliche Macht fokussieren');
    expect(flags(after)).toEqual([true, true, true, undefined]);
  });

  it('fremder Bogen: nicht gefunden', async () => {
    const { b, id } = await setup();
    const r = await b.act({ type: 'character.prepare', id, spells: [] }, isError);
    expect(errCode(r)).toBe('notFound');
  });
});
