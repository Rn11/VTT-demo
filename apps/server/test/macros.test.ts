import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_MACROS, type Macro, type MacroBar, type ServerMessage } from '@vtt/shared';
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

const barOf = (m: ServerMessage): MacroBar | null => (m.type === 'macros' ? m.state : null);
const isBar = (m: ServerMessage) => m.type === 'macros';
const attack: Macro = { kind: 'command', label: 'Angriff', text: '/r W20+5 Angriff' };
const table: Macro = { kind: 'table', label: 'Wetter', tableId: 'tab1', hidden: true };

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const connect = async (agent: typeof gm) => {
    const c = await Client.connect(srv.base, adv.id, agent);
    open.push(c);
    return c;
  };
  return { alex, connect, g: await connect(gm), a: await connect(alex), b: await connect(bea) };
}

describe('Makroleiste', () => {
  it('speichert je Person und schickt die Leiste nur an deren Fenster', async () => {
    const { alex, connect, g, a, b } = await setup();
    expect(a.state.macros).toEqual(EMPTY_MACROS);
    const second = await connect(alex);
    const other = second.next(isBar);
    const [sinceG, sinceB] = [g.messages.length, b.messages.length];

    const own = barOf(await a.act({ type: 'macro.set', slot: 9, macro: attack }, isBar))!;

    expect(own).toHaveLength(10);
    expect(own[9]).toEqual(attack);
    expect(barOf(await other)).toEqual(own);
    expect((await g.settle(sinceG)).filter(isBar)).toEqual([]);
    expect((await b.settle(sinceB)).filter(isBar)).toEqual([]);
    // Neu verbunden: Alex bekommt seine Leiste, die SL ihre leere.
    expect((await connect(alex)).state.macros).toEqual(own);
    expect(g.state.macros).toEqual(EMPTY_MACROS);
  });

  it('tauscht und leert Plätze', async () => {
    const { a } = await setup();
    await a.act({ type: 'macro.set', slot: 0, macro: attack }, isBar);
    const swapped = barOf(await a.act({ type: 'macro.swap', from: 0, to: 4 }, isBar))!;
    expect(swapped[0]).toBeNull();
    expect(swapped[4]).toEqual(attack);
    const cleared = barOf(await a.act({ type: 'macro.set', slot: 4, macro: null }, isBar))!;
    expect(cleared).toEqual(EMPTY_MACROS);
  });

  it('Tabellen und Gruppenproben gehören nur auf die Leiste der SL', async () => {
    const { g, a } = await setup();
    const request: Macro = {
      kind: 'request',
      label: 'Wahrnehmung',
      templateId: 'dnd5e',
      field: 'perception',
      dc: 15,
    };
    for (const macro of [table, request]) {
      const err = await a.act({ type: 'macro.set', slot: 0, macro }, (m) => m.type === 'error');
      expect(err).toMatchObject({ code: 'forbidden' });
      const ok = barOf(await g.act({ type: 'macro.set', slot: 0, macro }, isBar))!;
      expect(ok[0]).toEqual(macro);
    }
  });

  it('entfernter Spieler: Leiste wird gelöscht', async () => {
    const { g, a } = await setup();
    await a.act({ type: 'macro.set', slot: 0, macro: attack }, isBar);
    const id = a.state.me.playerId!;
    const count = () =>
      (srv.db.prepare('SELECT COUNT(*) AS n FROM macro_bars').get() as { n: number }).n;
    expect(count()).toBe(1);
    await g.act({ type: 'player.remove', id }, (m) => m.type === 'remove' && m.id === id);
    expect(count()).toBe(0);
  });
});
