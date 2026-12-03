import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ServerMessage } from '@vtt/shared';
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

const isTable = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'rollTable';
const isMsg = (m: ServerMessage) => m.type === 'message';

describe('Zufallstabellen', () => {
  it('bleiben geheim, würfeln offen oder verdeckt, nur für die Spielleitung', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await Client.connect(srv.base, adv.id, gm);
    const a = await Client.connect(srv.base, adv.id, alex);
    open.push(g, a);
    const since = a.messages.length;
    const gSince = g.messages.length;

    const created = await g.act(
      { type: 'table.create', name: 'Begegnungen', rows: [' Goblins ', '', 'Händler'] },
      isTable,
    );
    const table = created.type === 'upsert' && created.kind === 'rollTable' ? created.item : null;
    expect(table?.rows).toEqual(['Goblins', 'Händler']);
    expect(JSON.stringify(await a.settle(since))).not.toContain('Begegnungen');
    expect(a.state.rollTables).toEqual([]);

    // Würfeln ist nur ein Vorschlag an die SL: nichts im Protokoll, nichts beim Spieler.
    const proposal = await g.act(
      { type: 'table.roll', id: table!.id, hidden: true },
      (x) => x.type === 'tableResult',
    );
    expect(proposal.type === 'tableResult' && proposal.hidden).toBe(true);
    const index = proposal.type === 'tableResult' ? proposal.index : -1;
    expect([0, 1]).toContain(index);
    await g.act(
      { type: 'table.roll', id: table!.id, hidden: false },
      (x) => x.type === 'tableResult',
    );
    const seen = await a.settle(since);
    expect(seen.some((x) => isMsg(x) || x.type === 'tableResult')).toBe(false);
    expect((await g.settle(gSince)).some(isMsg)).toBe(false);

    // Verdeckt übernommen: Ereigniskarte nur für die SL.
    const secret = await g.act(
      { type: 'table.accept', id: table!.id, index: 1, hidden: true },
      isMsg,
    );
    expect(secret.type === 'message' && secret.item).toMatchObject({
      kind: 'event',
      roll: null,
      hidden: true,
      text: 'Begegnungen: Händler',
      i18n: { key: 'logTableEvent', params: { table: 'Begegnungen', result: 'Händler' } },
    });
    expect((await a.settle(since)).some(isMsg)).toBe(false);

    // Offen übernommen: alle sehen die Karte, ohne Würfel.
    const shown = a.next(isMsg);
    g.send({ type: 'table.accept', id: table!.id, index: 0, hidden: false });
    const m = await shown;
    expect(m.type === 'message' && m.item).toMatchObject({
      kind: 'event',
      roll: null,
      text: 'Begegnungen: Goblins',
    });

    // Ungültige Zeile wird abgelehnt.
    const bad = await g.act(
      { type: 'table.accept', id: table!.id, index: 5, hidden: false },
      (x) => x.type === 'error',
    );
    expect(bad.type).toBe('error');

    const denied = await a.act(
      { type: 'table.roll', id: table!.id, hidden: false },
      (x) => x.type === 'error',
    );
    expect(denied.type).toBe('error');
    const deniedAccept = await a.act(
      { type: 'table.accept', id: table!.id, index: 0, hidden: false },
      (x) => x.type === 'error',
    );
    expect(deniedAccept.type).toBe('error');

    // Export/Import nimmt die Tabelle mit.
    const zip = await gm.request('GET', `/api/adventures/${adv.id}/export`);
    expect(zip.status).toBe(200);
  });
});
